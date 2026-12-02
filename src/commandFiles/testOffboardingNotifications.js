console.log("Sending offboarding notification...");
import NotificationService from "../services/notification.service.js";
await NotificationService.sendOffboardingNotification({
  kycAccountId: "acct__9ufMPwMNuWYHF8urRRxeQ",
  status: "COMPLETED",
});
process.exit();