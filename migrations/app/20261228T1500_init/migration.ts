#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/700c8a448c62f0dddbfb293bb2c6b2c7f40d606d64583375d74c896cd4b8051e/contract';
import endContract from '../../snapshots/700c8a448c62f0dddbfb293bb2c6b2c7f40d606d64583375d74c896cd4b8051e/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'attendance_sessions',
        columns: [
          col('checkInAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('checkInMethod', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('checkOutAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('checkOutMethod', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('durationMinutes', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('membershipId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('recordedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('rejectionReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('scannerTerminalId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', {
            notNull: true,
            default: lit('INSIDE_GYM'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'attendance_sessions_checkInMethod_check_e15785df',
            sql`"checkInMethod" IN ('SELF_SERVICE', 'QR_SCANNER', 'ADMIN_MANUAL')`,
          ),
          checkExpression(
            'attendance_sessions_checkOutMethod_check_d3d01d47',
            sql`"checkOutMethod" IN ('SELF_SERVICE', 'QR_SCANNER', 'ADMIN_MANUAL')`,
          ),
          checkExpression(
            'attendance_sessions_state_check_a7b7e5ba',
            sql`"state" IN ('INSIDE_GYM', 'CHECKED_OUT', 'REJECTED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'audit_logs',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actorId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('entityId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('entityType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('ipAddress', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('metadata', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'class_bookings',
        columns: [
          col('bookedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('cancelledAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('classSessionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('BOOKED'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'class_bookings_status_check_dee13597',
            sql`"status" IN ('BOOKED', 'ATTENDED', 'CANCELLED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'class_sessions',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('gymClassId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sessionDate', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('SCHEDULED'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'class_sessions_status_check_9eaa8e3a',
            sql`"status" IN ('SCHEDULED', 'COMPLETED', 'CANCELLED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'diet_food_items',
        columns: [
          col('calories', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('carbsGrams', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('dietMealId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('fatGrams', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('proteinGrams', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('quantity', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sortOrder', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('unit', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'diet_meals',
        columns: [
          col('dietPlanId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('mealName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('mealTime', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('preparationNotes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sortOrder', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'diet_plans',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('language', 'text', {
            notNull: true,
            default: lit('EN'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('parentPlanId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('publishedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('DRAFT'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('targetCalories', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('trainerId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('trainerNotes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'diet_plans_language_check_40b88707',
            sql`"language" IN ('EN', 'BN', 'MIXED')`,
          ),
          checkExpression(
            'diet_plans_status_check_bc64f66b',
            sql`"status" IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'expenses',
        columns: [
          col('amountBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expenseDate', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('method', 'text', {
            notNull: true,
            default: lit('CASH'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('recordedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reference', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'expenses_category_check_7bed9715',
            sql`"category" IN ('RENT', 'ELECTRICITY', 'WATER', 'SALARIES', 'TRAINER_PAYOUTS', 'EQUIPMENT', 'MAINTENANCE', 'CLEANING', 'SUPPLEMENTS', 'OTHER')`,
          ),
          checkExpression(
            'expenses_method_check_3539c9dc',
            sql`"method" IN ('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK_TRANSFER', 'CARD', 'OTHER')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'gym_classes',
        columns: [
          col('capacity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('dayOfWeek', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('endTime', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('room', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('startTime', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('trainerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'gym_settings',
        columns: [
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('allowDueCheckIn', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('attendanceCooldownSec', 'int4', {
            notNull: true,
            default: lit(5),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('brandingJson', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('currency', 'text', {
            notNull: true,
            default: lit('BDT'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('defaultLanguage', 'text', {
            notNull: true,
            default: lit('EN'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('gracePeriodDays', 'int4', {
            notNull: true,
            default: lit(3),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('gymName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('logoUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('ptEnabled', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('receiptFooter', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tagline', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('timezone', 'text', {
            notNull: true,
            default: lit('Asia/Dhaka'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'gym_settings_defaultLanguage_check_ac50f75d',
            sql`"defaultLanguage" IN ('EN', 'BN', 'MIXED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'join_requests',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fullName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('planId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('preferredStartDate', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('reviewedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('reviewedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'join_requests_status_check_56005a61',
            sql`"status" IN ('PENDING', 'APPROVED', 'REJECTED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'members',
        columns: [
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('approvalStatus', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('assignedTrainerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('dateOfBirth', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('deletedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('emergencyContactName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('emergencyContactPhone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fullName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('gender', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberCode', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('photoUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'members_approvalStatus_check_40e639db',
            sql`"approvalStatus" IN ('PENDING', 'APPROVED', 'REJECTED')`,
          ),
          checkExpression(
            'members_status_check_bd7b8e2a',
            sql`"status" IN ('ACTIVE', 'EXPIRED', 'FROZEN', 'PENDING', 'SUSPENDED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'membership_cards',
        columns: [
          col('cardNumber', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('issuedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('qrToken', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('revokedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('rotatedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('ACTIVE'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'membership_cards_status_check_35f03e2c',
            sql`"status" IN ('ACTIVE', 'REVOKED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'membership_plans',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('durationDays', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('durationType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('features', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('isPopular', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('priceBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('registrationFeeBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'membership_plans_durationType_check_bb0b0786',
            sql`"durationType" IN ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'CUSTOM')`,
          ),
          checkExpression(
            'membership_plans_features_elem_not_null_1a661718',
            sql`array_position("features", NULL) IS NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'memberships',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('discountBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('dueAmountBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('endDate', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('frozenAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('frozenUntil', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('graceEndDate', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('packageFeeBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('paidAmountBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('paymentStatus', 'text', {
            notNull: true,
            default: lit('UNPAID'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('planId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('registrationFeeBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('startDate', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('suspendedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('totalPayableBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'memberships_paymentStatus_check_948779b1',
            sql`"paymentStatus" IN ('PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE', 'REFUNDED')`,
          ),
          checkExpression(
            'memberships_status_check_bd7b8e2a',
            sql`"status" IN ('ACTIVE', 'EXPIRED', 'FROZEN', 'PENDING', 'SUSPENDED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'notifications',
        columns: [
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isRead', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('readAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'password_reset_tokens',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tokenHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('usedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'payments',
        columns: [
          col('amountBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('membershipId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('method', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('paidAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('ptEnrollmentId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('purpose', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('receiptNumber', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('refundedAmountBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('senderMobile', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('transactionRef', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('verificationStatus', 'text', {
            notNull: true,
            default: lit('PENDING_VERIFICATION'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('verifiedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('verifiedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'payments_method_check_3539c9dc',
            sql`"method" IN ('CASH', 'BKASH', 'NAGAD', 'ROCKET', 'BANK_TRANSFER', 'CARD', 'OTHER')`,
          ),
          checkExpression(
            'payments_purpose_check_8099e588',
            sql`"purpose" IN ('MEMBERSHIP', 'PT', 'REGISTRATION', 'SUPPLEMENT', 'OTHER')`,
          ),
          checkExpression(
            'payments_verificationStatus_check_42f598bd',
            sql`"verificationStatus" IN ('VERIFIED', 'PENDING_VERIFICATION', 'REJECTED', 'REFUNDED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'progress_measurements',
        columns: [
          col('armsCm', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('chestCm', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('hipsCm', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('photoUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('recordedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('recordedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('strengthNotes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('waistCm', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
          col('weightKg', 'numeric(6,2)', {
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 6, scale: 2 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'pt_enrollments',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('dueAmountBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('endDate', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('packageId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('paidAmountBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('paymentStatus', 'text', {
            notNull: true,
            default: lit('UNPAID'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('remainingSessions', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('startDate', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING_PAYMENT'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('totalFeeBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('totalSessions', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('trainerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'pt_enrollments_paymentStatus_check_948779b1',
            sql`"paymentStatus" IN ('PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE', 'REFUNDED')`,
          ),
          checkExpression(
            'pt_enrollments_status_check_af0cbacd',
            sql`"status" IN ('PENDING_PAYMENT', 'PENDING_ASSIGNMENT', 'ACTIVE', 'SUSPENDED', 'COMPLETED', 'EXPIRED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'pt_packages',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('durationDays', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('priceBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('sessionsPerWeek', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('totalSessions', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'scanner_terminals',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastSeenAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('location', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('ENABLED'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('terminalKeyHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'scanner_terminals_status_check_2e56c58d',
            sql`"status" IN ('ENABLED', 'DISABLED', 'REVOKED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'sessions',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('ipAddress', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('revokedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tokenHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userAgent', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'supplement_movements',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('paymentId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('productId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('quantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('recordedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('totalAmountBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('unitPriceBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'supplement_movements_type_check_f7fed6a3',
            sql`"type" IN ('PURCHASE', 'SALE', 'ADJUSTMENT')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'supplement_products',
        columns: [
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('costPriceBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('lowStockThreshold', 'int4', {
            notNull: true,
            default: lit(5),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sku', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('stockQty', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('unitPriceBdt', 'numeric(12,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'tenants',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('domain', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'trainers',
        columns: [
          col('availabilityJson', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('baseSalaryBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('bio', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('commissionPercent', 'numeric(5,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric-bignumber@1', typeParams: { precision: 5, scale: 2 } },
          }),
          col('compensationModel', 'text', {
            notNull: true,
            default: lit('SALARY'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('deletedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fullName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('perSessionRateBdt', 'numeric(12,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 12, scale: 2 },
            },
          }),
          col('phone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('photoUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('specializations', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('ACTIVE'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'trainers_compensationModel_check_572d63ef',
            sql`"compensationModel" IN ('SALARY', 'PER_SESSION', 'COMMISSION', 'HYBRID')`,
          ),
          checkExpression(
            'trainers_specializations_elem_not_null_7b9c39a5',
            sql`array_position("specializations", NULL) IS NULL`,
          ),
          checkExpression(
            'trainers_status_check_2ace4085',
            sql`"status" IN ('ACTIVE', 'INACTIVE', 'ON_LEAVE')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'users',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('deletedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fullName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastLoginAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('passwordHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('role', 'text', {
            notNull: true,
            default: lit('USER'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('ACTIVE'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'users_role_check_689abfba',
            sql`"role" IN ('SUPER_ADMIN', 'ADMIN', 'TRAINER', 'MEMBER', 'USER')`,
          ),
          checkExpression(
            'users_status_check_d5998213',
            sql`"status" IN ('ACTIVE', 'PENDING', 'SUSPENDED', 'INACTIVE')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'workout_completion_logs',
        columns: [
          col('actualWeight', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('completedDate', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('completedSets', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workoutExerciseId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('workoutPlanId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'workout_days',
        columns: [
          col('dayNumber', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('isRestDay', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workoutPlanId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'workout_exercises',
        columns: [
          col('demoMediaUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('instructions', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('muscleGroup', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reps', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('restInterval', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sets', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('sortOrder', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('targetWeight', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tempo', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('workoutDayId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'workout_plans',
        columns: [
          col('coolDown', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('goal', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('language', 'text', {
            notNull: true,
            default: lit('EN'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('memberId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('parentPlanId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('publishedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('DRAFT'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tenantId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('trainerId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('trainerNotes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('warmUp', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workout_plans_language_check_40b88707',
            sql`"language" IN ('EN', 'BN', 'MIXED')`,
          ),
          checkExpression(
            'workout_plans_status_check_bc64f66b',
            sql`"status" IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'class_bookings',
        constraint: 'class_bookings_classSessionId_memberId_key',
        columns: ['classSessionId', 'memberId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'class_sessions',
        constraint: 'class_sessions_gymClassId_sessionDate_key',
        columns: ['gymClassId', 'sessionDate'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'gym_settings',
        constraint: 'gym_settings_tenantId_key',
        columns: ['tenantId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'members',
        constraint: 'members_tenantId_memberCode_key',
        columns: ['tenantId', 'memberCode'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'members',
        constraint: 'members_tenantId_phone_key',
        columns: ['tenantId', 'phone'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'members',
        constraint: 'members_userId_key',
        columns: ['userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'membership_cards',
        constraint: 'membership_cards_memberId_key',
        columns: ['memberId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'membership_cards',
        constraint: 'membership_cards_qrToken_key',
        columns: ['qrToken'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'membership_cards',
        constraint: 'membership_cards_tenantId_cardNumber_key',
        columns: ['tenantId', 'cardNumber'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'membership_plans',
        constraint: 'membership_plans_tenantId_slug_key',
        columns: ['tenantId', 'slug'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'password_reset_tokens',
        constraint: 'password_reset_tokens_tokenHash_key',
        columns: ['tokenHash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'payments',
        constraint: 'payments_tenantId_receiptNumber_key',
        columns: ['tenantId', 'receiptNumber'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'scanner_terminals',
        constraint: 'scanner_terminals_tenantId_name_key',
        columns: ['tenantId', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'scanner_terminals',
        constraint: 'scanner_terminals_terminalKeyHash_key',
        columns: ['terminalKeyHash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'sessions',
        constraint: 'sessions_tokenHash_key',
        columns: ['tokenHash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'supplement_products',
        constraint: 'supplement_products_tenantId_sku_key',
        columns: ['tenantId', 'sku'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'tenants',
        constraint: 'tenants_domain_key',
        columns: ['domain'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'tenants',
        constraint: 'tenants_slug_key',
        columns: ['slug'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'trainers',
        constraint: 'trainers_tenantId_phone_key',
        columns: ['tenantId', 'phone'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'trainers',
        constraint: 'trainers_userId_key',
        columns: ['userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'users',
        constraint: 'users_tenantId_email_key',
        columns: ['tenantId', 'email'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'users',
        constraint: 'users_tenantId_phone_key',
        columns: ['tenantId', 'phone'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workout_days',
        constraint: 'workout_days_workoutPlanId_dayNumber_key',
        columns: ['workoutPlanId', 'dayNumber'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_membershipId_idx_fdcfb7b5',
        columns: ['membershipId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_recordedById_idx_6595df66',
        columns: ['recordedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_scannerTerminalId_idx_55e769b4',
        columns: ['scannerTerminalId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_tenantId_checkInAt_idx_b309f4e9',
        columns: ['tenantId', 'checkInAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attendance_sessions',
        index: 'attendance_sessions_tenantId_memberId_state_idx_c3247467',
        columns: ['tenantId', 'memberId', 'state'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'audit_logs',
        index: 'audit_logs_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'audit_logs',
        index: 'audit_logs_tenantId_entityType_createdAt_idx_f915e4c9',
        columns: ['tenantId', 'entityType', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'audit_logs',
        index: 'audit_logs_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_bookings',
        index: 'class_bookings_classSessionId_idx_4fd9875e',
        columns: ['classSessionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_bookings',
        index: 'class_bookings_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_bookings',
        index: 'class_bookings_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_bookings',
        index: 'class_bookings_tenantId_memberId_idx_da14cb12',
        columns: ['tenantId', 'memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_sessions',
        index: 'class_sessions_gymClassId_idx_5cca787e',
        columns: ['gymClassId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_sessions',
        index: 'class_sessions_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'class_sessions',
        index: 'class_sessions_tenantId_sessionDate_idx_0512b2e8',
        columns: ['tenantId', 'sessionDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_food_items',
        index: 'diet_food_items_dietMealId_idx_23bc451b',
        columns: ['dietMealId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_food_items',
        index: 'diet_food_items_dietMealId_sortOrder_idx_4335fc15',
        columns: ['dietMealId', 'sortOrder'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_meals',
        index: 'diet_meals_dietPlanId_idx_88d6b9db',
        columns: ['dietPlanId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_meals',
        index: 'diet_meals_dietPlanId_sortOrder_idx_d053481f',
        columns: ['dietPlanId', 'sortOrder'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_plans',
        index: 'diet_plans_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_plans',
        index: 'diet_plans_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_plans',
        index: 'diet_plans_tenantId_memberId_status_idx_d12ecc57',
        columns: ['tenantId', 'memberId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_plans',
        index: 'diet_plans_tenantId_trainerId_idx_1c407119',
        columns: ['tenantId', 'trainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'diet_plans',
        index: 'diet_plans_trainerId_idx_3e70f981',
        columns: ['trainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'expenses',
        index: 'expenses_recordedById_idx_6595df66',
        columns: ['recordedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'expenses',
        index: 'expenses_tenantId_category_expenseDate_idx_979940d7',
        columns: ['tenantId', 'category', 'expenseDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'expenses',
        index: 'expenses_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'gym_classes',
        index: 'gym_classes_tenantId_dayOfWeek_isActive_idx_07ed0f0f',
        columns: ['tenantId', 'dayOfWeek', 'isActive'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'gym_classes',
        index: 'gym_classes_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'gym_classes',
        index: 'gym_classes_trainerId_idx_3e70f981',
        columns: ['trainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'join_requests',
        index: 'join_requests_planId_idx_5b32079a',
        columns: ['planId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'join_requests',
        index: 'join_requests_reviewedById_idx_e2835478',
        columns: ['reviewedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'join_requests',
        index: 'join_requests_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'join_requests',
        index: 'join_requests_tenantId_status_idx_d3d04256',
        columns: ['tenantId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'join_requests',
        index: 'join_requests_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'members',
        index: 'members_assignedTrainerId_idx_25864173',
        columns: ['assignedTrainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'members',
        index: 'members_tenantId_assignedTrainerId_idx_adaac36a',
        columns: ['tenantId', 'assignedTrainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'members',
        index: 'members_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'members',
        index: 'members_tenantId_status_approvalStatus_idx_1083c125',
        columns: ['tenantId', 'status', 'approvalStatus'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'membership_cards',
        index: 'membership_cards_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'membership_cards',
        index: 'membership_cards_tenantId_status_idx_d3d04256',
        columns: ['tenantId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'membership_plans',
        index: 'membership_plans_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'membership_plans',
        index: 'membership_plans_tenantId_isActive_idx_b4d0b12b',
        columns: ['tenantId', 'isActive'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'memberships',
        index: 'memberships_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'memberships',
        index: 'memberships_planId_idx_5b32079a',
        columns: ['planId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'memberships',
        index: 'memberships_tenantId_endDate_idx_49363571',
        columns: ['tenantId', 'endDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'memberships',
        index: 'memberships_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'memberships',
        index: 'memberships_tenantId_memberId_status_idx_d12ecc57',
        columns: ['tenantId', 'memberId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_tenantId_userId_isRead_idx_797356e5',
        columns: ['tenantId', 'userId', 'isRead'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'password_reset_tokens',
        index: 'password_reset_tokens_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_membershipId_idx_fdcfb7b5',
        columns: ['membershipId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_ptEnrollmentId_idx_e3d1d5ef',
        columns: ['ptEnrollmentId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_tenantId_memberId_idx_da14cb12',
        columns: ['tenantId', 'memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_tenantId_paidAt_idx_2af432d5',
        columns: ['tenantId', 'paidAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_tenantId_verificationStatus_idx_f01c7b10',
        columns: ['tenantId', 'verificationStatus'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'payments',
        index: 'payments_verifiedById_idx_dfd74b37',
        columns: ['verifiedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'progress_measurements',
        index: 'progress_measurements_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'progress_measurements',
        index: 'progress_measurements_recordedById_idx_6595df66',
        columns: ['recordedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'progress_measurements',
        index: 'progress_measurements_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'progress_measurements',
        index: 'progress_measurements_tenantId_memberId_recordedAt_idx_ad519c21',
        columns: ['tenantId', 'memberId', 'recordedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_enrollments',
        index: 'pt_enrollments_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_enrollments',
        index: 'pt_enrollments_packageId_idx_51f866f4',
        columns: ['packageId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_enrollments',
        index: 'pt_enrollments_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_enrollments',
        index: 'pt_enrollments_tenantId_memberId_status_idx_d12ecc57',
        columns: ['tenantId', 'memberId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_enrollments',
        index: 'pt_enrollments_tenantId_trainerId_status_idx_c54a9bb6',
        columns: ['tenantId', 'trainerId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_enrollments',
        index: 'pt_enrollments_trainerId_idx_3e70f981',
        columns: ['trainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_packages',
        index: 'pt_packages_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pt_packages',
        index: 'pt_packages_tenantId_isActive_idx_b4d0b12b',
        columns: ['tenantId', 'isActive'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'scanner_terminals',
        index: 'scanner_terminals_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'scanner_terminals',
        index: 'scanner_terminals_tenantId_status_idx_d3d04256',
        columns: ['tenantId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sessions',
        index: 'sessions_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sessions',
        index: 'sessions_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sessions',
        index: 'sessions_tenantId_userId_idx_6c855033',
        columns: ['tenantId', 'userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sessions',
        index: 'sessions_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_movements',
        index: 'supplement_movements_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_movements',
        index: 'supplement_movements_paymentId_idx_b2fe9a10',
        columns: ['paymentId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_movements',
        index: 'supplement_movements_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_movements',
        index: 'supplement_movements_recordedById_idx_6595df66',
        columns: ['recordedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_movements',
        index: 'supplement_movements_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_movements',
        index: 'supplement_movements_tenantId_productId_createdAt_idx_faa5b262',
        columns: ['tenantId', 'productId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_products',
        index: 'supplement_products_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplement_products',
        index: 'supplement_products_tenantId_isActive_idx_b4d0b12b',
        columns: ['tenantId', 'isActive'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'trainers',
        index: 'trainers_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'trainers',
        index: 'trainers_tenantId_status_idx_d3d04256',
        columns: ['tenantId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'users',
        index: 'users_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'users',
        index: 'users_tenantId_role_status_idx_0a715a39',
        columns: ['tenantId', 'role', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_completion_logs',
        index: 'idx_workout_logs_member_date',
        columns: ['tenantId', 'memberId', 'completedDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_completion_logs',
        index: 'workout_completion_logs_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_completion_logs',
        index: 'workout_completion_logs_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_completion_logs',
        index: 'workout_completion_logs_workoutExerciseId_idx_7dcac8bc',
        columns: ['workoutExerciseId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_completion_logs',
        index: 'workout_completion_logs_workoutPlanId_idx_b6e9908b',
        columns: ['workoutPlanId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_days',
        index: 'workout_days_workoutPlanId_idx_b6e9908b',
        columns: ['workoutPlanId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_exercises',
        index: 'workout_exercises_workoutDayId_idx_b8da42ee',
        columns: ['workoutDayId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_exercises',
        index: 'workout_exercises_workoutDayId_sortOrder_idx_2c77e1a4',
        columns: ['workoutDayId', 'sortOrder'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_plans',
        index: 'workout_plans_memberId_idx_76b3c263',
        columns: ['memberId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_plans',
        index: 'workout_plans_tenantId_idx_c93ed4f1',
        columns: ['tenantId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_plans',
        index: 'workout_plans_tenantId_memberId_status_idx_d12ecc57',
        columns: ['tenantId', 'memberId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_plans',
        index: 'workout_plans_tenantId_trainerId_idx_1c407119',
        columns: ['tenantId', 'trainerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workout_plans',
        index: 'workout_plans_trainerId_idx_3e70f981',
        columns: ['trainerId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'attendance_sessions',
        foreignKey: {
          name: 'attendance_sessions_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'attendance_sessions',
        foreignKey: {
          name: 'attendance_sessions_membershipId_fkey',
          columns: ['membershipId'],
          references: { schema: 'public', table: 'memberships', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'attendance_sessions',
        foreignKey: {
          name: 'attendance_sessions_recordedById_fkey',
          columns: ['recordedById'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'attendance_sessions',
        foreignKey: {
          name: 'attendance_sessions_scannerTerminalId_fkey',
          columns: ['scannerTerminalId'],
          references: { schema: 'public', table: 'scanner_terminals', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'attendance_sessions',
        foreignKey: {
          name: 'attendance_sessions_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'audit_logs',
        foreignKey: {
          name: 'audit_logs_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'audit_logs',
        foreignKey: {
          name: 'audit_logs_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'class_bookings',
        foreignKey: {
          name: 'class_bookings_classSessionId_fkey',
          columns: ['classSessionId'],
          references: { schema: 'public', table: 'class_sessions', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'class_bookings',
        foreignKey: {
          name: 'class_bookings_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'class_bookings',
        foreignKey: {
          name: 'class_bookings_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'class_sessions',
        foreignKey: {
          name: 'class_sessions_gymClassId_fkey',
          columns: ['gymClassId'],
          references: { schema: 'public', table: 'gym_classes', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'class_sessions',
        foreignKey: {
          name: 'class_sessions_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'diet_food_items',
        foreignKey: {
          name: 'diet_food_items_dietMealId_fkey',
          columns: ['dietMealId'],
          references: { schema: 'public', table: 'diet_meals', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'diet_meals',
        foreignKey: {
          name: 'diet_meals_dietPlanId_fkey',
          columns: ['dietPlanId'],
          references: { schema: 'public', table: 'diet_plans', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'diet_plans',
        foreignKey: {
          name: 'diet_plans_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'diet_plans',
        foreignKey: {
          name: 'diet_plans_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'diet_plans',
        foreignKey: {
          name: 'diet_plans_trainerId_fkey',
          columns: ['trainerId'],
          references: { schema: 'public', table: 'trainers', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'expenses',
        foreignKey: {
          name: 'expenses_recordedById_fkey',
          columns: ['recordedById'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'expenses',
        foreignKey: {
          name: 'expenses_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'gym_classes',
        foreignKey: {
          name: 'gym_classes_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'gym_classes',
        foreignKey: {
          name: 'gym_classes_trainerId_fkey',
          columns: ['trainerId'],
          references: { schema: 'public', table: 'trainers', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'gym_settings',
        foreignKey: {
          name: 'gym_settings_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'join_requests',
        foreignKey: {
          name: 'join_requests_planId_fkey',
          columns: ['planId'],
          references: { schema: 'public', table: 'membership_plans', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'join_requests',
        foreignKey: {
          name: 'join_requests_reviewedById_fkey',
          columns: ['reviewedById'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'join_requests',
        foreignKey: {
          name: 'join_requests_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'join_requests',
        foreignKey: {
          name: 'join_requests_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'members',
        foreignKey: {
          name: 'members_assignedTrainerId_fkey',
          columns: ['assignedTrainerId'],
          references: { schema: 'public', table: 'trainers', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'members',
        foreignKey: {
          name: 'members_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'members',
        foreignKey: {
          name: 'members_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'membership_cards',
        foreignKey: {
          name: 'membership_cards_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'membership_cards',
        foreignKey: {
          name: 'membership_cards_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'membership_plans',
        foreignKey: {
          name: 'membership_plans_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'memberships',
        foreignKey: {
          name: 'memberships_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'memberships',
        foreignKey: {
          name: 'memberships_planId_fkey',
          columns: ['planId'],
          references: { schema: 'public', table: 'membership_plans', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'memberships',
        foreignKey: {
          name: 'memberships_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'notifications',
        foreignKey: {
          name: 'notifications_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'notifications',
        foreignKey: {
          name: 'notifications_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'password_reset_tokens',
        foreignKey: {
          name: 'password_reset_tokens_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'payments',
        foreignKey: {
          name: 'payments_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'payments',
        foreignKey: {
          name: 'payments_membershipId_fkey',
          columns: ['membershipId'],
          references: { schema: 'public', table: 'memberships', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'payments',
        foreignKey: {
          name: 'payments_ptEnrollmentId_fkey',
          columns: ['ptEnrollmentId'],
          references: { schema: 'public', table: 'pt_enrollments', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'payments',
        foreignKey: {
          name: 'payments_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'payments',
        foreignKey: {
          name: 'payments_verifiedById_fkey',
          columns: ['verifiedById'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'progress_measurements',
        foreignKey: {
          name: 'progress_measurements_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'progress_measurements',
        foreignKey: {
          name: 'progress_measurements_recordedById_fkey',
          columns: ['recordedById'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'progress_measurements',
        foreignKey: {
          name: 'progress_measurements_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'pt_enrollments',
        foreignKey: {
          name: 'pt_enrollments_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'pt_enrollments',
        foreignKey: {
          name: 'pt_enrollments_packageId_fkey',
          columns: ['packageId'],
          references: { schema: 'public', table: 'pt_packages', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'pt_enrollments',
        foreignKey: {
          name: 'pt_enrollments_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'pt_enrollments',
        foreignKey: {
          name: 'pt_enrollments_trainerId_fkey',
          columns: ['trainerId'],
          references: { schema: 'public', table: 'trainers', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'pt_packages',
        foreignKey: {
          name: 'pt_packages_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'scanner_terminals',
        foreignKey: {
          name: 'scanner_terminals_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'sessions',
        foreignKey: {
          name: 'sessions_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'sessions',
        foreignKey: {
          name: 'sessions_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplement_movements',
        foreignKey: {
          name: 'supplement_movements_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplement_movements',
        foreignKey: {
          name: 'supplement_movements_paymentId_fkey',
          columns: ['paymentId'],
          references: { schema: 'public', table: 'payments', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplement_movements',
        foreignKey: {
          name: 'supplement_movements_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'supplement_products', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplement_movements',
        foreignKey: {
          name: 'supplement_movements_recordedById_fkey',
          columns: ['recordedById'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplement_movements',
        foreignKey: {
          name: 'supplement_movements_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplement_products',
        foreignKey: {
          name: 'supplement_products_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'trainers',
        foreignKey: {
          name: 'trainers_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'trainers',
        foreignKey: {
          name: 'trainers_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'users', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'users',
        foreignKey: {
          name: 'users_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_completion_logs',
        foreignKey: {
          name: 'workout_completion_logs_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_completion_logs',
        foreignKey: {
          name: 'workout_completion_logs_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_completion_logs',
        foreignKey: {
          name: 'workout_completion_logs_workoutExerciseId_fkey',
          columns: ['workoutExerciseId'],
          references: { schema: 'public', table: 'workout_exercises', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_completion_logs',
        foreignKey: {
          name: 'workout_completion_logs_workoutPlanId_fkey',
          columns: ['workoutPlanId'],
          references: { schema: 'public', table: 'workout_plans', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_days',
        foreignKey: {
          name: 'workout_days_workoutPlanId_fkey',
          columns: ['workoutPlanId'],
          references: { schema: 'public', table: 'workout_plans', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_exercises',
        foreignKey: {
          name: 'workout_exercises_workoutDayId_fkey',
          columns: ['workoutDayId'],
          references: { schema: 'public', table: 'workout_days', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_plans',
        foreignKey: {
          name: 'workout_plans_memberId_fkey',
          columns: ['memberId'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_plans',
        foreignKey: {
          name: 'workout_plans_tenantId_fkey',
          columns: ['tenantId'],
          references: { schema: 'public', table: 'tenants', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workout_plans',
        foreignKey: {
          name: 'workout_plans_trainerId_fkey',
          columns: ['trainerId'],
          references: { schema: 'public', table: 'trainers', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
