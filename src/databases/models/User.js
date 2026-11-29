import redisClient from "../../config/redis.config.js";

const CACHE_TTL = 604800; // 1 week

export default function User(sequelize, DataTypes) {
  const User = sequelize.define(
    "User",
    {
      id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      address: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      dob: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      phoneNumber: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      },
      password: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      avatar: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      role: {
        type: DataTypes.ENUM,
        values: ["ADMIN", "USER", "SELLER", "BOTH"],
        allowNull: true,
        defaultValue: "USER",
      },
      status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "active",
      },
      language: {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: "he",
      },
      hexSalt: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      logged_device_id: {
        type: DataTypes.STRING,
        allowNull: true,
      },
        passportId: {
          type: DataTypes.STRING,
          allowNull: true,
        },
        passportExpiryDate: {
          type: DataTypes.STRING,
          allowNull: true,
        },
        nationality: {
          type: DataTypes.STRING,
          allowNull: true,
        },
    },
    {
      tableName: "users",
      timestamps: true,
    }
  );

  // ==================================================
  // REDIS CACHE HELPERS
  // ==================================================

  const getCacheKey = (field, value) => {
    if (value === null || value === undefined) {
      return null;
    }

    return `user:${field}:${value}`;
  };

  const getInstanceCacheKeys = (data) => {
    if (!data) return [];

    return [
      getCacheKey("id", data.id),
      getCacheKey("phoneNumber", data.phoneNumber),
    ].filter(Boolean);
  };

  const deleteCacheKeys = async (keys = []) => {
    const uniqueKeys = [...new Set(keys.filter(Boolean))];

    if (!uniqueKeys.length) return;

    try {
      await redisClient.del(...uniqueKeys);
    } catch (error) {
      console.error("User Redis cache deletion error:", error.message);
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

  User.findOneCached = async function (options = {}) {
    const where = options.where || {};

    const supportedFields = ["id", "phoneNumber"];

    const matchingFields = supportedFields.filter(
      (field) =>
        Object.prototype.hasOwnProperty.call(where, field) &&
        where[field] !== null &&
        where[field] !== undefined
    );

    // console.log("Matching fields for cache:", matchingFields);
    // console.log("Number of keys in where clause:", Object.keys(where).length);
    // console.log("options object:", options);  
    // console.log("Only 'where' in options:", Object.keys(options).every((key) => key === "where"));

    // Cache only simple queries with exactly one identifier.
    // Complex queries fall back to normal Sequelize findOne.
    const canUseCache =
      matchingFields.length === 1 &&
      Object.keys(where).length === 1 &&
      Object.keys(options).every((key) => key === "where") &&
      !options.transaction;

      console.log("Can use cache:", canUseCache);
    if (!canUseCache) {
      return this.findOne(options);
    }

    const field = matchingFields[0];
    const cacheKey = getCacheKey(field, where[field]);

    // 1. Check Redis
    try {
      const cachedData = await redisClient.get(cacheKey);

      if (cachedData) {
        console.log("User data from cache for key:", cacheKey);
        try {
          const parsedData = JSON.parse(cachedData);

          return this.build(parsedData, {
            isNewRecord: false,
            raw: true,
          });
        } catch (parseError) {
          console.error("User Redis cache parsing error:", parseError.message);

          await deleteCacheKeys([cacheKey]);
        }
      }
    } catch (error) {
      console.error("User Redis read error:", error.message);
    }

    // 2. Cache MISS: Fetch from database
    console.log("User cache miss for key loading from database:", cacheKey);
    const result = await this.findOne(options);

    if (!result) {
      return null;
    }

    // 3. Save the same record under all of its identifiers
    try {
      const record = result.toJSON();
      const cacheKeys = getInstanceCacheKeys(record);
      const serializedData = JSON.stringify(record);

      await Promise.all(
        cacheKeys.map((key) =>
          redisClient.set(key, serializedData, "EX", CACHE_TTL)
        )
      );
    } catch (error) {
      console.error("User Redis write error:", error.message);
    }

    return result;
  };

  // ==================================================
  // INSTANCE HOOKS
  // CREATE / UPDATE / DELETE
  // ==================================================

  // Capture old identifiers before updating
  User.addHook("beforeUpdate", (instance) => {
    instance._previousCacheIdentifiers = {
      id: instance.previous("id") ?? instance.id,
      phoneNumber: instance.previous("phoneNumber") ?? instance.phoneNumber,
    };
  });

  User.addHook("afterCreate", async (instance, options) => {
    await invalidateAfterCommit(
      options.transaction,
      getInstanceCacheKeys(instance)
    );
  });

  User.addHook("afterUpdate", async (instance, options) => {
    const oldKeys = getInstanceCacheKeys(instance._previousCacheIdentifiers);
    const newKeys = getInstanceCacheKeys(instance);

    await invalidateAfterCommit(options.transaction, [...oldKeys, ...newKeys]);
  });

  User.addHook("afterDestroy", async (instance, options) => {
    await invalidateAfterCommit(
      options.transaction,
      getInstanceCacheKeys(instance)
    );
  });

  // ==================================================
  // BULK UPDATE HOOKS
  // ==================================================

  // Capture identifiers before bulk update
  User.addHook("beforeBulkUpdate", async (options) => {
    const rows = await User.findAll({
      where: options.where,
      attributes: ["id", "phoneNumber"],
      transaction: options.transaction,
    });

    options._previousCacheRows = rows.map((row) => row.toJSON());
  });

  // Invalidate old and new identifiers after bulk update
  User.addHook("afterBulkUpdate", async (options) => {
    const keys = [];

    for (const row of options._previousCacheRows || []) {
      keys.push(...getInstanceCacheKeys(row));
    }

    const updatedValues = options.attributes || {};

    if (updatedValues.id !== undefined) {
      keys.push(getCacheKey("id", updatedValues.id));
    }

    if (updatedValues.phoneNumber !== undefined) {
      keys.push(getCacheKey("phoneNumber", updatedValues.phoneNumber));
    }

    await invalidateAfterCommit(options.transaction, keys);
  });

  // ==================================================
  // BULK DELETE HOOKS
  // ==================================================

  // Capture identifiers before bulk delete
  User.addHook("beforeBulkDestroy", async (options) => {
    const rows = await User.findAll({
      where: options.where,
      attributes: ["id", "phoneNumber"],
      transaction: options.transaction,
      paranoid: options.force ? false : undefined,
    });

    options._cacheRowsToDelete = rows.map((row) => row.toJSON());
  });

  User.addHook("afterBulkDestroy", async (options) => {
    const keys = [];

    for (const row of options._cacheRowsToDelete || []) {
      keys.push(...getInstanceCacheKeys(row));
    }

    await invalidateAfterCommit(options.transaction, keys);
  });

  return User;
}
