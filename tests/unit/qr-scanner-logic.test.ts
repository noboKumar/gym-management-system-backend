import { describe, expect, it } from "vitest";
import {
  isValidGymQrPayload,
  normalizeGymQrPayload,
  ScanLockController,
} from "../../../gym-saas-frontend/src/features/attendance/utils/qr-scanner-logic.js";

describe("Camera QR Scanner Logic & Scan Lock", () => {
  it("validates real base64url gym QR payloads and rejects arbitrary text/URLs", () => {
    expect(isValidGymQrPayload("ihf_qr_c5YD8lQrY-N5lKYyYvr0XRZ3fPY3_8r3")).toBe(true);
    expect(isValidGymQrPayload("  ihf_qr_3Tb9jU8WOv0Is-TIwx1FjWvylKmB3Iuh  ")).toBe(true);
    expect(normalizeGymQrPayload("https://ironhouse.gym/scan?token=ihf_qr_Dwr_qJ98KYGsMZepDBwQ401x6xXiOj78")).toBe(
      "ihf_qr_Dwr_qJ98KYGsMZepDBwQ401x6xXiOj78"
    );
    expect(isValidGymQrPayload("https://example.com/random")).toBe(false);
    expect(isValidGymQrPayload("MEM-000124")).toBe(false);
    expect(isValidGymQrPayload("random printed text")).toBe(false);
  });

  it("enforces synchronous one-at-a-time lock and cooldowns", () => {
    const lock = new ScanLockController({
      sameTokenCooldownMs: 3500,
      globalCooldownMs: 600,
    });

    const tokenA = "ihf_qr_aaaaaaaaaaaaaaaaaaaaaaaa";
    const tokenB = "ihf_qr_bbbbbbbbbbbbbbbbbbbbbbbb";

    // First detection acquires lock
    expect(lock.tryAcquire(tokenA, 1000)).toBe(true);
    expect(lock.isLocked()).toBe(true);

    // Concurrent detections while processing are blocked
    expect(lock.tryAcquire(tokenA, 1050)).toBe(false);
    expect(lock.tryAcquire(tokenB, 1100)).toBe(false);

    // Release after request finishes at t=1300
    lock.release(tokenA, 1300);
    expect(lock.isLocked()).toBe(false);

    // Global cooldown blocks immediate re-scan within 600ms
    expect(lock.tryAcquire(tokenB, 1500)).toBe(false);

    // Different member can scan after global cooldown (t=2000 > 1300+600)
    expect(lock.tryAcquire(tokenB, 2000)).toBe(true);
    lock.release(tokenB, 2200);

    // Same tokenA is still within 3500ms cooldown from t=1300? Wait: lastToken is now tokenB
    expect(lock.tryAcquire(tokenB, 3000)).toBe(false);
    expect(lock.tryAcquire(tokenB, 6000)).toBe(true);
  });
});
