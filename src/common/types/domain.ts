export type UserRole = "SUPER_ADMIN" | "ADMIN" | "TRAINER" | "MEMBER" | "USER";
export type AccountStatus = "ACTIVE" | "PENDING" | "SUSPENDED" | "INACTIVE";
export type LanguagePreference = "EN" | "BN" | "MIXED";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";
export type MembershipStatus = "ACTIVE" | "EXPIRED" | "FROZEN" | "PENDING" | "SUSPENDED";
export type PaymentStatus = "PAID" | "PARTIALLY_PAID" | "UNPAID" | "OVERDUE" | "REFUNDED";
export type PackageDurationType =
  | "DAILY"
  | "WEEKLY"
  | "MONTHLY"
  | "QUARTERLY"
  | "HALF_YEARLY"
  | "YEARLY"
  | "CUSTOM";
export type CompensationModel = "SALARY" | "PER_SESSION" | "COMMISSION" | "HYBRID";
export type TrainerStatus = "ACTIVE" | "INACTIVE" | "ON_LEAVE";
export type CardStatus = "ACTIVE" | "REVOKED";
export type TerminalStatus = "ENABLED" | "DISABLED" | "REVOKED";
export type AttendanceState = "INSIDE_GYM" | "CHECKED_OUT" | "REJECTED";
export type AttendanceMethod = "SELF_SERVICE" | "QR_SCANNER" | "ADMIN_MANUAL";
export type PtEnrollmentStatus =
  | "PENDING_PAYMENT"
  | "PENDING_ASSIGNMENT"
  | "ACTIVE"
  | "SUSPENDED"
  | "COMPLETED"
  | "EXPIRED";
export type PlanStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type PaymentPurpose = "MEMBERSHIP" | "PT" | "REGISTRATION" | "SUPPLEMENT" | "OTHER";
export type PaymentMethod =
  | "CASH"
  | "BKASH"
  | "NAGAD"
  | "ROCKET"
  | "BANK_TRANSFER"
  | "CARD"
  | "OTHER";
export type PaymentVerificationStatus =
  | "VERIFIED"
  | "PENDING_VERIFICATION"
  | "REJECTED"
  | "REFUNDED";
export type ExpenseCategory =
  | "RENT"
  | "ELECTRICITY"
  | "WATER"
  | "SALARIES"
  | "TRAINER_PAYOUTS"
  | "EQUIPMENT"
  | "MAINTENANCE"
  | "CLEANING"
  | "SUPPLEMENTS"
  | "OTHER";
export type ClassSessionStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED";
export type ClassBookingStatus = "BOOKED" | "ATTENDED" | "CANCELLED";
export type InventoryMovementType = "PURCHASE" | "SALE" | "ADJUSTMENT";
