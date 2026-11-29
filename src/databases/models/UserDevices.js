import moment from "moment-timezone";
import "../../config/environment.js";
import redisClient from "../../config/redis.config.js";

const CACHE_TTL = 604800; // 1 week

export default function UserDevices(sequelize, DataTypes) {
  const UserDevices = sequelize.define(
    "UserDevices",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      userId: {
        type: DataTypes.BIGINT,
        allowNull: false,
      },
      deviceName: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      deviceID: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      deviceType: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      lastLoggedInLocation: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      firstLoggedIn: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: DataTypes.NOW,
      },
      lastLoggedIn: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: DataTypes.NOW,
      },
      latitude: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      longitude: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      tableName: "user_devices",
      timestamps: true,
    }
  );

  // ==================================================
  // REDIS CACHE HELPERS
  // ==================================================

  const isKeyValue = (value) =>
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint";

  const getIdCacheKey = (id) =>
    isKeyValue(id) ? `userDevice:id:${id}` : null;

  const getUserDeviceCacheKey = (userId, deviceID) =>
    isKeyValue(userId) && isKeyValue(deviceID)
      ? `userDevice:userId:${userId}:deviceID:${deviceID}`
      : null;

  const getInstanceCacheKeys = (data) => {
    if (!data) return [];

    return [
      getIdCacheKey(data.id),
      getUserDeviceCacheKey(data.userId, data.deviceID),
    ].filter(Boolean);
  };

  const deleteCacheKeys = async (keys = []) => {
    const uniqueKeys = [...new Set(keys.filter(Boolean))];

    if (!uniqueKeys.length) return;

    try {
      await redisClient.del(...uniqueKeys);
    } catch (error) {
      console.error("UserDevices Redis cache deletion error:", error.message);
    }
  };

  const invalidateAfterCommit = async (transaction, keys) => {
    if (transaction) {
      transaction.afterCommit(async () => {
        await deleteCacheKeys(keys);
      });
    } else {
      await deleteCacheKeys(keys);
    }
  };

  // ==================================================
  // CACHE-ENABLED FIND ONE
  // ==================================================

  // Supports { id } or { userId, deviceID }. Other queries fall back to findOne.
  UserDevices.findOneCached = async function (options = {}) {
    const where = options.where || {};
    const whereKeys = Object.keys(where);

    let cacheKey = null;
    if (whereKeys.length === 1 && whereKeys[0] === "id") {
      cacheKey = getIdCacheKey(where.id);
    } else if (
      whereKeys.length === 2 &&
      whereKeys.includes("userId") &&
      whereKeys.includes("deviceID")
    ) {
      cacheKey = getUserDeviceCacheKey(where.userId, where.deviceID);
    }

    const canUseCache =
      cacheKey !== null &&
      Object.keys(options).every((key) => key === "where") &&
      !options.transaction;

    if (!canUseCache) {
      return this.findOne(options);
    }

    // 1. Check Redis
    try {
      const cachedData = await redisClient.get(cacheKey);

      if (cachedData) {
        console.log("UserDevices cache hit for key:", cacheKey);
        try {
          return this.build(JSON.parse(cachedData), {
            isNewRecord: false,
            raw: true,
          });
        } catch (parseError) {
          console.error(
            "UserDevices Redis cache parsing error:",
            parseError.message
          );
          await deleteCacheKeys([cacheKey]);
        }
      }
    } catch (error) {
      console.error("UserDevices Redis read error:", error.message);
    }

    // 2. Cache MISS: fetch from database
    console.log("UserDevices cache miss for key:", cacheKey);
    const result = await this.findOne(options);

    if (!result) {
      return null;
    }

    // 3. Save the same record under all of its identifiers
    try {
      const record = result.toJSON();
      const serializedData = JSON.stringify(record);

      await Promise.all(
        getInstanceCacheKeys(record).map((key) =>
          redisClient.set(key, serializedData, "EX", CACHE_TTL)
        )
      );
    } catch (error) {
      console.error("UserDevices Redis write error:", error.message);
    }

    return result;
  };

  // ==================================================
  // INSTANCE HOOKS
  // CREATE / UPDATE / DELETE
  // ==================================================

  // Capture old identifiers before updating
  UserDevices.addHook("beforeUpdate", (instance) => {
    instance._previousCacheIdentifiers = {
      id: instance.previous("id") ?? instance.id,
      userId: instance.previous("userId") ?? instance.userId,
      deviceID: instance.previous("deviceID") ?? instance.deviceID,
    };
  });

  UserDevices.addHook("afterCreate", async (instance, options) => {
    await invalidateAfterCommit(
      options.transaction,
      getInstanceCacheKeys(instance)
    );
  });

  UserDevices.addHook("afterUpdate", async (instance, options) => {
    const oldKeys = getInstanceCacheKeys(instance._previousCacheIdentifiers);
    const newKeys = getInstanceCacheKeys(instance);

    await invalidateAfterCommit(options.transaction, [...oldKeys, ...newKeys]);
  });

  UserDevices.addHook("afterDestroy", async (instance, options) => {
    await invalidateAfterCommit(
      options.transaction,
      getInstanceCacheKeys(instance)
    );
  });

  // ==================================================
  // BULK UPDATE HOOKS
  // ==================================================

  // Capture identifiers of rows matched by the bulk update
  UserDevices.addHook("beforeBulkUpdate", async (options) => {
    const rows = await UserDevices.findAll({
      where: options.where,
      attributes: ["id", "userId", "deviceID"],
      transaction: options.transaction,
    });

    options._previousCacheRows = rows.map((row) => row.toJSON());
  });

  // Invalidate old keys and the keys the updated rows will have
  UserDevices.addHook("afterBulkUpdate", async (options) => {
    const updatedValues = options.attributes || {};
    const keys = [];

    for (const row of options._previousCacheRows || []) {
      keys.push(...getInstanceCacheKeys(row));
      keys.push(...getInstanceCacheKeys({ ...row, ...updatedValues }));
    }

    await invalidateAfterCommit(options.transaction, keys);
  });

  // ==================================================
  // BULK DELETE HOOKS
  // ==================================================

  // Capture identifiers before bulk delete
  UserDevices.addHook("beforeBulkDestroy", async (options) => {
    const rows = await UserDevices.findAll({
      where: options.where,
      attributes: ["id", "userId", "deviceID"],
      transaction: options.transaction,
    });

    options._cacheRowsToDelete = rows.map((row) => row.toJSON());
  });

  UserDevices.addHook("afterBulkDestroy", async (options) => {
    const keys = [];

    for (const row of options._cacheRowsToDelete || []) {
      keys.push(...getInstanceCacheKeys(row));
    }

    await invalidateAfterCommit(options.transaction, keys);
  });

  return UserDevices;
}
