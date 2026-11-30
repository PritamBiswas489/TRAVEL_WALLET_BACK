import UserFullRefundService from '../services/userFullRefund.service.js';
(async () => {
  try {
    await UserFullRefundService.handleFinalRefundStatus({ paymentIntentRefundId: 21 });
  } catch (error) {
    console.error(error);
  }
})();