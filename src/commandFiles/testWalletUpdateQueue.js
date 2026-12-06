import { enqueueUpdateTransactions } from "../queues/airwallexTransactionUpdate.queue.js";
enqueueUpdateTransactions({userId:26, updateFunction: "updateWalletTransactions"});