import AirwallexPaymentService from "../services/airwallexPayment.service.js";
import AirwallexWalletAmountTrackService from "../services/airwallexWalletAmountTrack.service.js";
const userId = 23;
 
const Refundable = await new Promise((resolve, reject) => {
  AirwallexWalletAmountTrackService.getRefundableAmount({userId}, (error, response) => {
    if (error) return reject(error);
    resolve(response?.data?.Refundable);
  });
});
console.log("Refundable amount:", Refundable);

process.exit();
 