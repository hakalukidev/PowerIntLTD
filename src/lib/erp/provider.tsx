'use client'

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { increment, onValue, ref, runTransaction, set, update } from 'firebase/database'

import { deleteCloudinaryImage } from '@/lib/cloudinary'
import { createDefaultERPData } from '@/lib/erp/defaultData'
import type {
  AdvanceRequestInput,
  AdvanceRequestRecord,
  BatteryReportInput,
  BatteryReportRecord,
  BusinessEntryInput,
  BusinessEntryRecord,
  BusinessInput,
  BusinessRecord,
  AttendanceStatus,
  AuditEntryRecord,
  ChangeRequestAction,
  ChangeRequestKind,
  ChangeRequestRecord,
  DeliveryDetailsInput,
  DeliveryPostInput,
  OrderDelivery,
  EditableSubmissionKind,
  OrderRequestEdit,
  SubmissionEdit,
  SubmissionPatch,
  BankAccountInput,
  CourierInput,
  CourierRecord,
  CreditLedgerEntryInput,
  CreditLedgerEntryRecord,
  CustomerCommitment,
  CustomerCommitmentInput,
  CustomerInput,
  CustomerRecord,
  LedgerEntryRequestRecord,
  OrderCancellationRequestRecord,
  DocumentPhoto,
  DamageProductInput,
  DamageProductRecord,
  ComplaintInput,
  CommentInput,
  ReplacementInput,
  ReplacementReturnInput,
  DepositInput,
  LeadApprovalStatus,
  LeadInput,
  LeadRecord,
  EmployeeApprovalInput,
  EmployeeInput,
  EmployeeRecord,
  ERPData,
  ExpenseInput,
  InvestorInput,
  OrderInput,
  OrderRecord,
  OrderStatusConfig,
  ProductInput,
  ProductRecord,
  PurchaseInput,
  RecordSaleInput,
  RoleInput,
  RoleRecord,
  SalaryPaymentEntry,
  SalaryPaymentInput,
  SalaryRecord,
  SalesTargetRecord,
  SellerInput,
  SellerTransactionInput,
  SettingsRecord,
  SupplierInput,
  SupplierPaymentInput,
  SupplierReturnInput,
  SupplierDocumentInput,
  SupplierProductTermInput,
  SupplierRecord,
  TaskInput,
  TaskRecord,
  UserInput,
  LoginHistoryEntry,
  UserRecord,
  WarehouseInput,
  ZoneInput,
  ZoneRecord,
  DepotInput,
  DepotRecord,
  PortalTransactionKind,
  PurchaseRequestRecord,
  StockAdjustmentInput,
  StockAdjustmentRecord,
  StockTransferInput,
  StockTransferRecord,
  OrderStockState,
  EmployeeAdvanceInput,
  EmployeeAdvanceRecord,
  CommissionAuthorizationInput,
  CommissionAuthorizationRecord,
  PriceTier,
} from '@/lib/erp/types'
import { priceTiersOf, saleTypeOf, validateTiers } from '@/lib/erp/pricing'
import {
  approvalBlockReason,
  approvalStage,
  canAuthorizeCommission,
  computeMonthlyPay,
  createId,
  CUSTOMER_CODE_PREFIX,
  currentMonthKey,
  dayKey,
  effectiveRole,
  inCommissionWindow,
  DEFAULT_COMMISSION_PER_UNIT,
  DEFAULT_MONTHLY_AMOUNT_TARGET,
  DEFAULT_MONTHLY_UNIT_TARGET,
  DEFAULT_PROBATION_MONTHS,
  EMPLOYEE_EXPENSE_CATEGORIES,
  getOrderStatus,
  isOrderCancelled,
  getOrderStatuses,
  getPermissions,
  getProductStatus,
  PROTECTED_ORDER_STATUS_IDS,
  getTargetAchievement,
  hasPermission as hasPermissionCheck,
  isZoneInCharge,
  canActAtStage,
  rolesForStage,
  type ApprovalParticipants,
  type ApprovalStage,
  nextEmployeeCode,
  deriveOrderStatus,
  nextDeliveredAt,
  orderLineStates,
  nextPartyCode,
  receivableOf,
  SUPPLIER_CODE_PREFIX,
  TA_CATEGORY,
  toArray,
  userRoleIds,
  userRoleNames,
  supplierPaymentMethodLabel,
} from '@/lib/erp/utils'
import {
  inMemoryPersistence,
  onAuthStateChanged,
  onIdTokenChanged,
  setPersistence,
  signInWithCustomToken,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth'

import { auth, database } from '@/lib/firebase/config'
import { computeCustomerBalance, customerBalanceBefore, openingDueEntryId, reversedOrderIds } from './ledger'
import { BUSINESS_ENTRY_LABELS } from './business'
import { planStockMoves, resolveWarehouseLines, STOCK_ADJUSTMENT_REASONS, stockInWarehouse, stockMove, warehouseStock, withStockHistory, type StockMove } from './stock'
import { resolveRoles } from './roles'
import {
  cleanLines,
  complaintRef,
  COMPLAINT_TYPE_LABELS,
  findAlreadyReplaced,
  isReplacementComplaint,
  lineItems,
  replacementForComplaint,
  replacementRef,
  returnProgress,
  returnRef,
  summarizeLines,
} from './replacementLinks'
import { accessScopeFor, customerInScope, customerZoneId, resolveCustomerZone, scopeDataToUserZones, subZoneKey } from './zones'

const DEFAULT_ERP_DATA = createDefaultERPData()

const ATTENDANCE_HANDLER_PERMISSIONS = ['attendance.view', 'attendance.edit']

/** What an inventory manager picked by an admin can do: all of inventory, stock and warehouses, and damage products. */
export const INVENTORY_MANAGER_PERMISSIONS = [
  'dashboard.view',
  'inventory.view',
  'inventory.create',
  'inventory.edit',
  'inventory.delete',
  'damage_products.view',
  'damage_products.create',
  'damage_products.edit',
  'damage_products.delete',
  'suppliers.view',
]

const CHANGE_KIND_LABELS: Record<ChangeRequestKind, string> = {
  customer: 'dealer',
  supplier: 'supplier',
  credit_entry: 'credit sheet entry',
  expense: 'expense',
}

const CHANGE_ACTION_LABELS: Record<ChangeRequestAction, string> = {
  create: 'add',
  update: 'edit',
  delete: 'delete',
}

type ERPContextValue = {
  data: ERPData | null
  loading: boolean
  error: string | null
  users: UserRecord[]
  currentUser: UserRecord | null
  currentPermissions: string[]
  /** Resolves with where the account belongs: the ERP workspace, or the dealer/supplier portal. */
  login: (identifier: string, password: string) => Promise<{ portal: boolean }>
  /** Signed in as a dealer or supplier: no ERP data is loaded, the portal APIs serve their own sheet. */
  isPortalUser: boolean
  /** Calls one of the app's API routes as the signed-in account and returns its JSON, throwing its error. */
  authorizedFetch: <T = unknown>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>
  logout: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
  fetchLoginHistory: (userId: string) => Promise<LoginHistoryEntry[]>
  createUser: (input: UserInput) => Promise<void>
  updateUser: (userId: string, input: UserInput) => Promise<void>
  deleteUser: (userId: string) => Promise<void>
  createRole: (input: RoleInput) => Promise<void>
  updateRole: (roleId: string, input: RoleInput) => Promise<void>
  deleteRole: (roleId: string, reassignRoleId?: string) => Promise<void>
  reviewRoleRequest: (userId: string, roleId: string, decision: 'approve' | 'reject') => Promise<void>
  hasPermission: (permission: string) => boolean
  /**
   * The signed-in user's role needs an admin's approval for changes (the Accountant). Their saves
   * and deletes of dealers, suppliers, credit sheet entries and expenses then only file a change
   * request, and saves resolve with an empty id.
   */
  changesNeedApproval: boolean
  reviewChangeRequest: (requestId: string, decision: 'approve' | 'reject') => Promise<void>
  saveCustomer: (input: CustomerInput, customerId?: string) => Promise<string>
  deleteCustomer: (customerId: string) => Promise<void>
  saveCustomerCommitment: (customerId: string, input: CustomerCommitmentInput, commitmentId?: string) => Promise<void>
  deleteCustomerCommitment: (customerId: string, commitmentId: string) => Promise<void>
  /** The Authorizer submits a zone in charge's commitment to the Chairman, who gives the final approval; either may reject it. */
  reviewCustomerCommitment: (customerId: string, commitmentId: string, decision: 'approve' | 'reject') => Promise<void>
  saveZone: (input: ZoneInput, zoneId?: string) => Promise<string>
  deleteZone: (zoneId: string) => Promise<void>
  /** Saves a depot; a new depot also gets its own warehouse for its dealers' deliveries. */
  saveDepot: (input: DepotInput, depotId?: string) => Promise<string>
  deleteDepot: (depotId: string) => Promise<void>
  /** Puts dealers under a saved depot, or takes them out of their depot when `depotId` is empty. */
  setDealersDepot: (customerIds: string[], depotId: string) => Promise<void>
  /** Depot prices by product id; `null` drops a product back to the zone or wholesale price. */
  saveDepotPrices: (depotId: string, prices: Record<string, number | null>) => Promise<void>
  saveSupplier: (input: SupplierInput, supplierId?: string) => Promise<string>
  deleteSupplier: (supplierId: string) => Promise<void>
  saveProduct: (input: ProductInput, productId?: string) => Promise<string>
  deleteProduct: (productId: string) => Promise<void>
  saveWarehouse: (input: WarehouseInput, warehouseId?: string) => Promise<string>
  deleteWarehouse: (warehouseId: string) => Promise<void>
  recordPurchase: (input: PurchaseInput) => Promise<void>
  reviewPurchaseRequest: (requestId: string, decision: 'approve' | 'reject') => Promise<void>
  /** Moving stock between warehouses waits for the Authorizer and the Chairman; it moves on final approval. */
  submitStockTransfer: (input: StockTransferInput) => Promise<void>
  reviewStockTransfer: (transferId: string, decision: 'approve' | 'reject') => Promise<void>
  /** A stock change by hand (or a new product's opening stock) waits for the Authorizer and the Chairman. */
  submitStockAdjustment: (input: StockAdjustmentInput) => Promise<void>
  reviewStockAdjustment: (adjustmentId: string, decision: 'approve' | 'reject') => Promise<void>
  /**
   * Moves the whole order, and with it every one of its products, to `status`. Cancelling an order
   * or bringing a cancelled one back changes the dealer's due, so that is sent for approval instead
   * (`requested`); every other move is made straight away (`changed`).
   */
  updateOrderStatus: (orderId: string, status: OrderRecord['status']) => Promise<'changed' | 'requested'>
  /** The Authorizer sends a cancellation (or reinstatement) on; the Chairman's approval applies it. */
  reviewOrderCancellation: (requestId: string, decision: 'approve' | 'reject') => Promise<void>
  /** Moves one product of an order; the order's status follows its products. Not to a cancelling status. */
  updateOrderItemStatus: (orderId: string, itemIndex: number, status: OrderRecord['status']) => Promise<void>
  setCustomerCreditLimit: (customerId: string, creditLimit: number) => Promise<void>
  saveZonePrices: (zoneId: string, prices: Record<string, number | null>) => Promise<void>
  /** Prices for every dealer: each product's general (wholesale) price. */
  saveGeneralPrices: (prices: Record<string, number>) => Promise<void>
  /** Cash prices for every dealer (product id → price); `null` removes a product's cash price. */
  saveCashPrices: (prices: Record<string, number | null>) => Promise<void>
  /**
   * Quantity prices for every dealer: minimum 1 first, minimums going up. The minimum-1 price
   * becomes the general price; `null` (or only the minimum-1 row) removes the quantity prices.
   */
  savePriceTiers: (productId: string, tiers: PriceTier[] | null) => Promise<void>
  /** Prices for one dealer only; `null` drops the dealer back to their depot, zone or general price. */
  saveDealerPrices: (customerId: string, prices: Record<string, number | null>) => Promise<void>
  /** Dealers of a zone who keep the general price instead of the zone's prices. */
  saveZonePriceExclusions: (zoneId: string, customerIds: string[]) => Promise<void>
  updateSettings: (input: Partial<SettingsRecord>) => Promise<void>
  /** Admin only: adds a status, or renames / recolours one when `statusId` is given. Returns its id. */
  saveOrderStatus: (input: Pick<OrderStatusConfig, 'label' | 'color' | 'isFinal' | 'isDelivered' | 'isCancelled'>, statusId?: string) => Promise<string>
  /** Admin only: saves the workflow order of every status, first to last. */
  reorderOrderStatuses: (statusIds: string[]) => Promise<void>
  /** Admin only: removes a status, moving every order on it to `replacementId` first. */
  deleteOrderStatus: (statusId: string, replacementId: string) => Promise<void>
  submitDeposit: (input: DepositInput) => Promise<void>
  reviewDeposit: (depositId: string, decision: 'approve' | 'reject') => Promise<void>
  submitComplaint: (input: ComplaintInput) => Promise<void>
  reviewComplaint: (complaintId: string, decision: 'approve' | 'reject') => Promise<void>
  submitComment: (input: CommentInput) => Promise<void>
  reviewComment: (commentId: string, decision: 'approve' | 'reject', note?: string) => Promise<void>
  submitReplacement: (input: ReplacementInput) => Promise<void>
  reviewReplacement: (replacementId: string, decision: 'approve' | 'reject') => Promise<void>
  submitReplacementReturn: (input: ReplacementReturnInput) => Promise<void>
  reviewReplacementReturn: (returnId: string, decision: 'approve' | 'reject') => Promise<void>
  saveReturnComment: (replacementId: string, productId: string, text: string) => Promise<void>
  /** After final approval: keeps an uploaded courier receipt / booking slip photo on the return. */
  addReturnCourierImage: (returnId: string, image: { url: string; publicId: string }) => Promise<void>
  removeReturnCourierImage: (returnId: string, imageId: string) => Promise<void>
  submitExpense: (input: ExpenseInput) => Promise<void>
  reviewExpense: (expenseId: string, decision: 'approve' | 'reject') => Promise<void>
  saveSupplierReturn: (input: SupplierReturnInput) => Promise<void>
  deleteSupplierReturn: (returnId: string) => Promise<void>
  saveSupplierDocument: (input: SupplierDocumentInput) => Promise<void>
  saveSupplierProductTerm: (input: SupplierProductTermInput) => Promise<void>
  deleteSupplierProductTerm: (termId: string) => Promise<void>
  /** Removes the document record and its file from storage. */
  deleteSupplierDocument: (documentId: string) => Promise<void>
  saveBankAccount: (input: BankAccountInput, accountId?: string) => Promise<void>
  deleteBankAccount: (accountId: string) => Promise<void>
  submitSupplierPayment: (input: SupplierPaymentInput) => Promise<void>
  reviewSupplierPayment: (paymentId: string, decision: 'approve' | 'reject') => Promise<void>
  submitOrderRequest: (input: OrderInput) => Promise<void>
  editOrderRequest: (requestId: string, edit: OrderRequestEdit) => Promise<void>
  reviewOrderRequest: (requestId: string, decision: 'approve' | 'reject') => Promise<void>
  /** Picks the warehouse, delivery man and courier for an approved order and sends it out. */
  postDelivery: (orderId: string, input: DeliveryPostInput) => Promise<void>
  /** Changes the delivery details of a posted delivery that is not submitted yet. */
  updateDeliveryDetails: (orderId: string, input: DeliveryDetailsInput) => Promise<void>
  /** Attaches the delivery document and sends the delivery to the audit. */
  submitDelivery: (orderId: string, document: { url: string; publicId: string }) => Promise<void>
  editSubmission: (kind: EditableSubmissionKind, id: string, patch: SubmissionPatch) => Promise<void>
  /** Marks employees present or absent on a day (`YYYY-MM-DD`); `null` clears a mark. */
  markAttendance: (day: string, marks: Record<string, AttendanceStatus | null>) => Promise<void>
  /** Admin, a role with `attendance.edit`, or a user an admin picked as an attendance handler. */
  canTakeAttendance: boolean
  createTask: (input: TaskInput) => Promise<void>
  updateTaskStatus: (taskId: string, status: TaskRecord['status']) => Promise<void>
  markNotificationRead: (notificationId: string) => Promise<void>
  markAllNotificationsRead: (notificationIds: string[]) => Promise<void>
  saveExpense: (input: ExpenseInput, expenseId?: string) => Promise<void>
  saveInvestor: (input: InvestorInput, investorId?: string) => Promise<void>
  deleteExpense: (expenseId: string) => Promise<void>
  saveSeller: (input: SellerInput, sellerId?: string) => Promise<void>
  deleteSeller: (sellerId: string) => Promise<void>
  recordSellerTransaction: (input: SellerTransactionInput) => Promise<void>
  deleteSellerTransaction: (transactionId: string) => Promise<void>
  recordCreditLedgerEntry: (input: CreditLedgerEntryInput) => Promise<void>
  reviewLedgerEntryRequest: (requestId: string, decision: 'approve' | 'reject') => Promise<void>
  deleteCreditLedgerEntry: (entryId: string) => Promise<void>
  saveCourier: (input: CourierInput, courierId?: string) => Promise<void>
  updateCourierStatus: (courierId: string, status: CourierRecord['status']) => Promise<void>
  deleteCourier: (courierId: string) => Promise<void>
  /** Resolves to the report's id. */
  saveDamageProduct: (input: DamageProductInput, damageProductId?: string) => Promise<string | undefined>
  updateDamageProductStatus: (damageProductId: string, status: DamageProductRecord['status']) => Promise<void>
  deleteDamageProduct: (damageProductId: string) => Promise<void>
  saveLead: (input: LeadInput, leadId?: string) => Promise<void>
  deleteLead: (leadId: string) => Promise<void>
  reviewLead: (leadId: string, decision: 'approve' | 'reject', reason?: string) => Promise<void>
  /** `submitForApproval` saves a new entry as a pending joining form even when an admin fills it in. */
  saveEmployee: (input: EmployeeInput, employeeId?: string, options?: { submitForApproval?: boolean }) => Promise<string>
  /** Approving gives the employee their staff id; the approved record is returned so the joining letter can be made from it. */
  reviewEmployee: (employeeId: string, decision: 'approve' | 'reject', input?: EmployeeApprovalInput) => Promise<EmployeeRecord>
  /** Gives an approved employee a staff id if they have none and marks the joining letter issued. */
  issueJoiningLetter: (employeeId: string) => Promise<EmployeeRecord>
  deleteEmployee: (employeeId: string) => Promise<void>
  recordSale: (input: RecordSaleInput) => Promise<void>
  saveSalaryPayment: (input: SalaryPaymentInput) => Promise<void>
  saveEmployeeAdvance: (input: EmployeeAdvanceInput) => Promise<void>
  deleteEmployeeAdvance: (advanceId: string) => Promise<void>
  saveBatteryReport: (input: BatteryReportInput, reportId?: string) => Promise<string>
  deleteBatteryReport: (reportId: string) => Promise<void>
  saveBusiness: (input: BusinessInput, businessId?: string) => Promise<string>
  deleteBusiness: (businessId: string) => Promise<void>
  /** An admin's entry is booked at once; anyone else's waits for an admin. */
  submitBusinessEntry: (input: BusinessEntryInput) => Promise<void>
  reviewBusinessEntry: (entryId: string, decision: 'approve' | 'reject') => Promise<void>
  deleteBusinessEntry: (entryId: string) => Promise<void>
  requestAdvance: (input: AdvanceRequestInput) => Promise<void>
  reviewAdvanceRequest: (requestId: string, decision: 'approve' | 'reject', options?: { amount?: number; method?: string; note?: string }) => Promise<void>
  /** Asks the owner to allow commission for a month the employee missed the 80% target. */
  requestCommissionAuthorization: (input: CommissionAuthorizationInput) => Promise<void>
  /** Owner (or admin) approves or rejects a commission request. */
  reviewCommissionAuthorization: (requestId: string, decision: 'approve' | 'reject', note?: string) => Promise<void>
}

const ERPContext = createContext<ERPContextValue | undefined>(undefined)
const CURRENT_USER_STORAGE_KEY = 'ims-current-user'

// The database hands lists back as objects keyed by index, and drops empty ones.
function normalizeExtraPhotos(extraPhotos?: Record<string, DocumentPhoto[]> | null) {
  return Object.fromEntries(
    Object.entries(extraPhotos ?? {})
      .map(([key, photos]) => [key, Object.values(photos ?? {}).filter((photo) => photo?.url)] as const)
      .filter(([, photos]) => photos.length)
  )
}

function normalizeCustomerRecord(customer: CustomerRecord): CustomerRecord {
  const now = new Date().toISOString()

  return {
    ...customer,
    company: customer.company || 'Retail',
    phone: customer.phone || '',
    email: customer.email || '',
    location: customer.location || '',
    due: Number(customer.due ?? 0),
    nid: customer.nid || '',
    tradeLicenseNo: customer.tradeLicenseNo || '',
    nomineeName: customer.nomineeName || '',
    nomineeNid: customer.nomineeNid || '',
    thana: customer.thana || '',
    district: customer.district || '',
    chequeNumber: customer.chequeNumber || '',
    bankName: customer.bankName || '',
    branchName: customer.branchName || '',
    nidCopyUrl: customer.nidCopyUrl || '',
    nidCopyPublicId: customer.nidCopyPublicId || '',
    tradeLicenseCopyUrl: customer.tradeLicenseCopyUrl || '',
    tradeLicenseCopyPublicId: customer.tradeLicenseCopyPublicId || '',
    passportPhotoUrl: customer.passportPhotoUrl || '',
    passportPhotoPublicId: customer.passportPhotoPublicId || '',
    bankDocumentUrl: customer.bankDocumentUrl || '',
    bankDocumentPublicId: customer.bankDocumentPublicId || '',
    dealerPhotoUrl: customer.dealerPhotoUrl || '',
    dealerPhotoPublicId: customer.dealerPhotoPublicId || '',
    signatureUrl: customer.signatureUrl || '',
    signaturePublicId: customer.signaturePublicId || '',
    extraPhotos: normalizeExtraPhotos(customer.extraPhotos),
    createdAt: customer.createdAt || now,
    updatedAt: customer.updatedAt || customer.createdAt || now,
  }
}

function normalizeZoneMap(zones?: Record<string, ZoneRecord> | null) {
  return Object.fromEntries(
    Object.entries(zones ?? {}).map(([id, zone]) => [
      id,
      {
        ...zone,
        id,
        name: zone.name || 'Unnamed zone',
        thanas: zone.thanas ?? [],
        districts: zone.districts ?? [],
        managerIds: zone.managerIds ?? [],
      },
    ])
  )
}

function normalizeCustomerMap(customers?: Record<string, CustomerRecord> | null) {
  return Object.fromEntries(
    Object.entries(customers ?? {}).map(([id, customer]) => [id, normalizeCustomerRecord(customer)])
  )
}

function normalizeSupplierRecord(supplier: SupplierRecord): SupplierRecord {
  const now = new Date().toISOString()

  return {
    ...supplier,
    company: supplier.company || supplier.name || 'Supplier',
    phone: supplier.phone || '',
    email: supplier.email || '',
    location: supplier.location || '',
    supplierType: supplier.supplierType ?? 'local',
    country: supplier.country || 'Bangladesh',
    lcNumber: supplier.lcNumber || '',
    lcStatus: supplier.lcStatus ?? 'not-required',
    productCost: Number(supplier.productCost ?? 0),
    shippingCost: Number(supplier.shippingCost ?? 0),
    customsDuty: Number(supplier.customsDuty ?? 0),
    otherCost: Number(supplier.otherCost ?? 0),
    currency: supplier.currency || 'BDT',
    notes: supplier.notes || '',
    // Firebase drops empty arrays, so older suppliers come back without this.
    suppliedProducts: Array.isArray(supplier.suppliedProducts) ? supplier.suppliedProducts : [],
    openingDue: Number(supplier.openingDue ?? 0),
    bankAccountName: supplier.bankAccountName || '',
    bankAccountNumber: supplier.bankAccountNumber || '',
    bankName: supplier.bankName || '',
    bankBranch: supplier.bankBranch || '',
    supplyStartDate: supplier.supplyStartDate || '',
    bankRoutingNumber: supplier.bankRoutingNumber || '',
    bankSwiftCode: supplier.bankSwiftCode || '',
    mobileBankingNumber: supplier.mobileBankingNumber || '',
    nid: supplier.nid || '',
    tradeLicenseNo: supplier.tradeLicenseNo || '',
    nomineeName: supplier.nomineeName || '',
    nomineeNid: supplier.nomineeNid || '',
    chequeNumber: supplier.chequeNumber || '',
    supplierPhotoUrl: supplier.supplierPhotoUrl || '',
    supplierPhotoPublicId: supplier.supplierPhotoPublicId || '',
    bankDocumentUrl: supplier.bankDocumentUrl || '',
    bankDocumentPublicId: supplier.bankDocumentPublicId || '',
    nidCopyUrl: supplier.nidCopyUrl || '',
    nidCopyPublicId: supplier.nidCopyPublicId || '',
    tradeLicenseCopyUrl: supplier.tradeLicenseCopyUrl || '',
    tradeLicenseCopyPublicId: supplier.tradeLicenseCopyPublicId || '',
    passportPhotoUrl: supplier.passportPhotoUrl || '',
    passportPhotoPublicId: supplier.passportPhotoPublicId || '',
    signatureUrl: supplier.signatureUrl || '',
    signaturePublicId: supplier.signaturePublicId || '',
    createdAt: supplier.createdAt || now,
    updatedAt: supplier.updatedAt || supplier.createdAt || now,
  }
}

function normalizeSupplierMap(suppliers?: Record<string, SupplierRecord> | null) {
  return Object.fromEntries(
    Object.entries(suppliers ?? {}).map(([id, supplier]) => [id, normalizeSupplierRecord(supplier)])
  )
}

function normalizeEmployeeRecord(employee: EmployeeRecord): EmployeeRecord {
  return {
    ...employee,
    zoneId: employee.zoneId || '',
    area: employee.area || '',
    fatherName: employee.fatherName || '',
    motherName: employee.motherName || '',
    dateOfBirth: employee.dateOfBirth || '',
    nid: employee.nid || '',
    experience: employee.experience || '',
    compensationType: employee.compensationType ?? 'salary',
    // Employees saved before the joining-form approval step existed are already on the payroll.
    approvalStatus: employee.approvalStatus ?? 'approved',
    submittedBy: employee.submittedBy || '',
    approvedBy: employee.approvedBy || '',
    approvedAt: employee.approvedAt || '',
    baseSalary: Number(employee.baseSalary ?? 0),
    taDa: Number(employee.taDa ?? 0),
    daPerDay: Number(employee.daPerDay ?? 0),
    houseRent: Number(employee.houseRent ?? 0),
    mobileBill: Number(employee.mobileBill ?? 0),
    commissionPerUnit: Number(employee.commissionPerUnit ?? 0),
  }
}

function normalizeProductRecord(product: ProductRecord): ProductRecord {
  return {
    ...product,
    serialNumber: product.serialNumber || '',
    warrantyMonths: Number(product.warrantyMonths ?? 0),
  }
}

function normalizeProductMap(products?: Record<string, ProductRecord> | null) {
  return Object.fromEntries(
    Object.entries(products ?? {}).map(([id, product]) => [id, normalizeProductRecord(product)])
  )
}

function normalizeOrderRecord(order: OrderRecord): OrderRecord {
  const now = new Date().toISOString()

  return {
    ...order,
    billNumber: order.billNumber || `INV-${order.id.replace(/\D/g, '').slice(-6) || Date.now()}`,
    paymentDueDate: order.paymentDueDate || order.deliveryDate || now,
    dueReference: order.dueReference ?? '',
    overdueNotified: order.overdueNotified ?? false,
  }
}

const SUBMISSION_KIND_LABELS: Record<EditableSubmissionKind, string> = {
  deposits: 'deposit',
  supplierPayments: 'supplier payment',
  expenses: 'expense',
}

const SUBMISSION_FIELD_LABELS: Record<keyof SubmissionPatch, string> = {
  amount: 'Amount',
  date: 'Date',
  note: 'Note',
  method: 'Method',
  purpose: 'Purpose',
  category: 'Category',
}

function normalizeOrderMap(orders?: Record<string, OrderRecord> | null) {
  return Object.fromEntries(
    Object.entries(orders ?? {}).map(([id, order]) => [id, normalizeOrderRecord(order)])
  )
}

function normalizeERPData(data: ERPData | null): ERPData {
  const source = data ?? ({} as Partial<ERPData>)

  return {
    permissions: DEFAULT_ERP_DATA.permissions,
    roles: resolveRoles(source.roles),
    users: source.users ?? {},
    warehouses: source.warehouses ?? {},
    suppliers: normalizeSupplierMap(source.suppliers),
    customers: normalizeCustomerMap(source.customers),
    zones: normalizeZoneMap(source.zones),
    depots: source.depots ?? {},
    products: normalizeProductMap(source.products),
    orders: normalizeOrderMap(source.orders),
    purchases: source.purchases ?? {},
    tasks: source.tasks ?? {},
    notifications: source.notifications ?? {},
    activities: source.activities ?? {},
    expenses: source.expenses ?? {},
    sellers: source.sellers ?? {},
    sellerTransactions: source.sellerTransactions ?? {},
    creditLedgerEntries: source.creditLedgerEntries ?? {},
    ledgerEntryRequests: source.ledgerEntryRequests ?? {},
    orderCancellationRequests: source.orderCancellationRequests ?? {},
    deposits: source.deposits ?? {},
    complaints: source.complaints ?? {},
    comments: source.comments ?? {},
    replacements: source.replacements ?? {},
    replacementReturns: source.replacementReturns ?? {},
    supplierReturns: source.supplierReturns ?? {},
    supplierDocuments: source.supplierDocuments ?? {},
    supplierProductTerms: source.supplierProductTerms ?? {},
    bankAccounts: source.bankAccounts ?? {},
    supplierPayments: source.supplierPayments ?? {},
    orderRequests: source.orderRequests ?? {},
    changeRequests: source.changeRequests ?? {},
    purchaseRequests: source.purchaseRequests ?? {},
    stockTransfers: source.stockTransfers ?? {},
    stockAdjustments: source.stockAdjustments ?? {},
    auditLog: source.auditLog ?? {},
    attendance: source.attendance ?? {},
    couriers: source.couriers ?? {},
    damageProducts: source.damageProducts ?? {},
    leads: source.leads ?? {},
    investors: source.investors ?? {},
    employees: Object.fromEntries(
      Object.entries(source.employees ?? {}).map(([id, employee]) => [id, normalizeEmployeeRecord(employee)])
    ),
    salesTargets: source.salesTargets ?? {},
    salaries: source.salaries ?? {},
    employeeAdvances: source.employeeAdvances ?? {},
    commissionAuthorizations: source.commissionAuthorizations ?? {},
    advanceRequests: source.advanceRequests ?? {},
    batteryReports: source.batteryReports ?? {},
    businesses: source.businesses ?? {},
    businessEntries: source.businessEntries ?? {},
    settings: {
      ...DEFAULT_ERP_DATA.settings,
      ...source.settings,
    },
    meta: {
      ...DEFAULT_ERP_DATA.meta,
      ...source.meta,
    },
  }
}

function clearLegacySession() {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.removeItem(CURRENT_USER_STORAGE_KEY)
}

function getAuthOrThrow() {
  if (!auth) {
    throw new Error('Firebase Authentication is only available in the browser.')
  }

  return auth
}

function getDatabaseOrThrow() {
  if (!database) {
    throw new Error('Firebase Realtime Database is only available in the browser.')
  }

  return database
}

function normalizeProductInput(input: ProductInput) {
  return {
    name: input.name.trim(),
    category: input.category?.trim() ?? '',
    brand: input.brand?.trim() ?? '',
    sku: input.sku.trim().toUpperCase(),
    serialNumber: input.serialNumber?.trim() ?? '',
    warrantyMonths: Math.max(input.warrantyMonths ?? 0, 0),
    warehouseId: input.warehouseId,
    supplierId: input.supplierId?.trim() ?? '',
    purchasePrice: input.purchasePrice,
    sellingPrice: input.sellingPrice,
    wholesalePrice: input.wholesalePrice ?? input.sellingPrice,
    minStock: input.minStock,
    maxStock: Math.max(input.maxStock ?? 0, 0),
    description: input.description?.trim() ?? '',
    imageUrl: input.imageUrl?.trim() ?? '',
    imagePublicId: input.imagePublicId?.trim() ?? '',
  }
}

function normalizeWarehouseInput(input: WarehouseInput) {
  return {
    name: input.name.trim(),
    location: input.location.trim(),
  }
}

function normalizeCustomerInput(input: CustomerInput) {
  return {
    name: input.name.trim(),
    company: input.company?.trim() || 'Retail',
    phone: input.phone.trim(),
    email: input.email?.trim() ?? '',
    location: input.location?.trim() ?? '',
    leadSource: input.leadSource ?? 'local-marketing',
    reminderCustomer: input.reminderCustomer ?? false,
    nid: input.nid?.trim() ?? '',
    tradeLicenseNo: input.tradeLicenseNo?.trim() ?? '',
    nomineeName: input.nomineeName?.trim() ?? '',
    nomineeNid: input.nomineeNid?.trim() ?? '',
    thana: input.thana?.trim() ?? '',
    district: input.district?.trim() ?? '',
    chequeNumber: input.chequeNumber?.trim() ?? '',
    bankName: input.bankName?.trim() ?? '',
    branchName: input.branchName?.trim() ?? '',
    nidCopyUrl: input.nidCopyUrl ?? '',
    nidCopyPublicId: input.nidCopyPublicId ?? '',
    tradeLicenseCopyUrl: input.tradeLicenseCopyUrl ?? '',
    tradeLicenseCopyPublicId: input.tradeLicenseCopyPublicId ?? '',
    passportPhotoUrl: input.passportPhotoUrl ?? '',
    passportPhotoPublicId: input.passportPhotoPublicId ?? '',
    bankDocumentUrl: input.bankDocumentUrl ?? '',
    bankDocumentPublicId: input.bankDocumentPublicId ?? '',
    dealerPhotoUrl: input.dealerPhotoUrl ?? '',
    dealerPhotoPublicId: input.dealerPhotoPublicId ?? '',
    signatureUrl: input.signatureUrl ?? '',
    signaturePublicId: input.signaturePublicId ?? '',
    extraPhotos: normalizeExtraPhotos(input.extraPhotos),
    zoneId: input.zoneId ?? '',
    creditLimit: Math.max(input.creditLimit ?? 0, 0),
    depotId: input.depotId ?? '',
  }
}

function normalizeSupplierInput(input: SupplierInput, existing?: SupplierRecord | null) {
  // Bank and document fields left out of the input (quick create, LC status changes) keep their stored value.
  const bankField = (value: string | undefined, current: string | undefined) => value?.trim() ?? current ?? ''

  return {
    name: input.name.trim(),
    company: input.company?.trim() || input.name.trim(),
    phone: input.phone.trim(),
    email: input.email?.trim() ?? '',
    location: input.location?.trim() ?? '',
    supplierType: input.supplierType ?? 'local',
    country: input.country?.trim() || 'Bangladesh',
    lcNumber: input.lcNumber?.trim() ?? '',
    lcStatus: input.lcStatus ?? 'not-required',
    productCost: Math.max(input.productCost ?? 0, 0),
    shippingCost: Math.max(input.shippingCost ?? 0, 0),
    customsDuty: Math.max(input.customsDuty ?? 0, 0),
    otherCost: Math.max(input.otherCost ?? 0, 0),
    currency: input.currency?.trim().toUpperCase() || 'BDT',
    notes: input.notes?.trim() ?? '',
    suppliedProducts: Array.from(new Set((input.suppliedProducts ?? []).map((name) => name.trim()).filter(Boolean))),
    openingDue: Math.max(input.openingDue ?? existing?.openingDue ?? 0, 0),
    bankAccountName: bankField(input.bankAccountName, existing?.bankAccountName),
    bankAccountNumber: bankField(input.bankAccountNumber, existing?.bankAccountNumber),
    bankName: bankField(input.bankName, existing?.bankName),
    bankBranch: bankField(input.bankBranch, existing?.bankBranch),
    bankRoutingNumber: bankField(input.bankRoutingNumber, existing?.bankRoutingNumber),
    bankSwiftCode: bankField(input.bankSwiftCode, existing?.bankSwiftCode).toUpperCase(),
    mobileBankingNumber: bankField(input.mobileBankingNumber, existing?.mobileBankingNumber),
    nid: bankField(input.nid, existing?.nid),
    tradeLicenseNo: bankField(input.tradeLicenseNo, existing?.tradeLicenseNo),
    nomineeName: bankField(input.nomineeName, existing?.nomineeName),
    nomineeNid: bankField(input.nomineeNid, existing?.nomineeNid),
    chequeNumber: bankField(input.chequeNumber, existing?.chequeNumber),
    supplierPhotoUrl: bankField(input.supplierPhotoUrl, existing?.supplierPhotoUrl),
    supplierPhotoPublicId: bankField(input.supplierPhotoPublicId, existing?.supplierPhotoPublicId),
    bankDocumentUrl: bankField(input.bankDocumentUrl, existing?.bankDocumentUrl),
    bankDocumentPublicId: bankField(input.bankDocumentPublicId, existing?.bankDocumentPublicId),
    nidCopyUrl: bankField(input.nidCopyUrl, existing?.nidCopyUrl),
    nidCopyPublicId: bankField(input.nidCopyPublicId, existing?.nidCopyPublicId),
    tradeLicenseCopyUrl: bankField(input.tradeLicenseCopyUrl, existing?.tradeLicenseCopyUrl),
    tradeLicenseCopyPublicId: bankField(input.tradeLicenseCopyPublicId, existing?.tradeLicenseCopyPublicId),
    passportPhotoUrl: bankField(input.passportPhotoUrl, existing?.passportPhotoUrl),
    passportPhotoPublicId: bankField(input.passportPhotoPublicId, existing?.passportPhotoPublicId),
    signatureUrl: bankField(input.signatureUrl, existing?.signatureUrl),
    signaturePublicId: bankField(input.signaturePublicId, existing?.signaturePublicId),
    supplyStartDate: bankField(input.supplyStartDate, existing?.supplyStartDate),
  }
}

/** The database sections whose records wait for the Authorizer and then the final approval. */
type ApprovalSection =
  | 'deposits'
  | 'orderRequests'
  | 'ledgerEntryRequests'
  | 'orderCancellationRequests'
  | 'supplierPayments'
  | 'expenses'
  | 'changeRequests'
  | 'purchaseRequests'
  | 'stockTransfers'
  | 'stockAdjustments'

const APPROVAL_SECTION_LABELS: Record<ApprovalSection, { action: string; module: string; title: string }> = {
  deposits: { action: 'deposit', module: 'customers', title: 'Deposit' },
  orderRequests: { action: 'order_request', module: 'sales', title: 'Order' },
  ledgerEntryRequests: { action: 'ledger_entry', module: 'customers', title: 'Ledger entry' },
  orderCancellationRequests: { action: 'order_cancellation', module: 'sales', title: 'Order cancellation' },
  supplierPayments: { action: 'supplier_payment', module: 'suppliers', title: 'Supplier payment' },
  expenses: { action: 'expense', module: 'finance', title: 'Expense' },
  changeRequests: { action: 'change', module: 'approvals', title: 'Change' },
  purchaseRequests: { action: 'purchase', module: 'inventory', title: 'Purchase' },
  stockTransfers: { action: 'stock_transfer', module: 'inventory', title: 'Stock transfer' },
  stockAdjustments: { action: 'stock_adjustment', module: 'inventory', title: 'Stock adjustment' },
}

/**
 * `approved` applies a change straight away; only an approved change request does that, and it
 * passes the request's own approval as `alsoWrite`, saved in the same update as the change.
 */
type ApplyOptions = { approved?: boolean; alsoWrite?: Record<string, unknown> }

/** How long a final approval in progress holds a submission before someone else may try again. */
const REVIEW_LOCK_MS = 2 * 60 * 1000

/** Expense records carry no `updatedAt`. */
const SECTIONS_WITHOUT_UPDATED_AT: ApprovalSection[] = ['expenses']

/**
 * An order's stock movements of one kind, one per product (lines of the same product together).
 * `reserve` and `release` change no warehouse, so they make no stock history rows; `delivery` and
 * `delivery_reversed` do, and are written with `withStockHistory`.
 */
function orderStockMoves(
  order: Pick<OrderRecord, 'id' | 'billNumber' | 'items'>,
  kind: 'reserve' | 'release' | 'delivery' | 'delivery_reversed',
  date: string,
  warehouseId?: string
): StockMove[] {
  const quantities = new Map<string, number>()
  order.items.forEach((item) => quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity))
  const moveRef = { kind: 'order' as const, id: order.id, label: order.billNumber }
  return [...quantities].map(([productId, quantity]) => stockMove(kind, productId, quantity, { warehouseId, date, ref: moveRef }))
}

export function ERPProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<ERPData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  // Which session the token is for. Until its claims are read, nothing is loaded, so a dealer's
  // session never tries (and fails) to open the ERP data.
  const [portalClaim, setPortalClaim] = useState<{ uid: string; portal: boolean } | null>(null)
  const currentUserId = authUser?.uid ?? null
  const claimResolved = !authUser || portalClaim?.uid === authUser.uid
  const isPortalUser = Boolean(authUser && portalClaim?.uid === authUser.uid && portalClaim.portal)

  useEffect(() => {
    if (!authUser) {
      setPortalClaim(null)
      return
    }

    let cancelled = false
    authUser
      .getIdTokenResult()
      .then((result) => {
        if (!cancelled) setPortalClaim({ uid: authUser.uid, portal: result.claims.portal === true })
      })
      .catch(() => {
        if (!cancelled) setPortalClaim({ uid: authUser.uid, portal: false })
      })

    return () => {
      cancelled = true
    }
  }, [authUser])

  useEffect(() => {
    clearLegacySession()

    if (!auth) {
      setAuthReady(true)
      return
    }

    // In-memory persistence keeps auto-login off: closing or reloading the tab
    // drops the session and the user lands back on the sign-in screen.
    void setPersistence(auth, inMemoryPersistence)

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setAuthUser(user)
      setAuthReady(true)
    })

    // Keeps `authUser` pointing at a token the database rules will still accept.
    const unsubscribeToken = onIdTokenChanged(auth, (user) => setAuthUser(user))

    return () => {
      unsubscribeAuth()
      unsubscribeToken()
    }
  }, [])

  useEffect(() => {
    if (!authReady) {
      return
    }

    if (!authUser) {
      setData(null)
      setError(null)
      setLoading(false)
      return
    }

    if (!claimResolved) {
      setLoading(true)
      return
    }

    // Dealers and suppliers cannot read the ERP data; the portal pages load their own sheet.
    if (isPortalUser) {
      setData(null)
      setError(null)
      setLoading(false)
      return
    }

    setLoading(true)

    let unsubscribe = () => undefined

    try {
      const db = getDatabaseOrThrow()
      const erpRef = ref(db, 'erp')

      unsubscribe = onValue(
        erpRef,
        (snapshot) => {
          setData(normalizeERPData(snapshot.val() as ERPData | null))
          setLoading(false)
        },
        (reason) => {
          setError(reason.message)
          setLoading(false)
        }
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Firebase Realtime Database is unavailable.')
      setLoading(false)
    }

    return () => unsubscribe()
  }, [authReady, authUser, claimResolved, isPortalUser])

  const users = useMemo(() => {
    return [...toArray(data?.users)].sort((left, right) => left.name.localeCompare(right.name))
  }, [data?.users])

  const currentUser = useMemo(
    () => users.find((user) => user.id === currentUserId) ?? null,
    [currentUserId, users]
  )
  /** Who moved the stock, for the stock history. */
  const stockBy = () => ({ id: currentUser?.id ?? '', name: currentUser?.name ?? '' })

  const currentPermissions = useMemo(() => {
    const permissions = new Set(getPermissions(data, currentUser))
    // Users an admin picked as attendance handlers get attendance access whatever their role.
    if (currentUser && data?.settings.attendanceHandlerIds?.includes(currentUser.id)) {
      ATTENDANCE_HANDLER_PERMISSIONS.forEach((permission) => permissions.add(permission))
    }
    // Likewise, the users an admin put in charge of inventory run stock and the warehouses.
    if (currentUser && data?.settings.inventoryManagerIds?.includes(currentUser.id)) {
      INVENTORY_MANAGER_PERMISSIONS.forEach((permission) => permissions.add(permission))
    }
    return Array.from(permissions)
  }, [currentUser, data])
  const canTakeAttendance = currentPermissions.includes('attendance.edit')
  const zoneViewOnly = useMemo(() => isZoneInCharge(currentUser, toArray(data?.zones)), [currentUser, data?.zones])

  /** Stops a zone in charge from changing client data, whichever screen the change comes from. */
  function viewOnlyForZone<Args extends unknown[], Result>(action: (...args: Args) => Promise<Result>) {
    return async (...args: Args) => {
      if (zoneViewOnly) {
        throw new Error('You can only view the client data of your zone. Changes are not allowed.')
      }
      return action(...args)
    }
  }

  // A Firebase account is not enough on its own: the matching ERP record has to
  // exist and still be active, otherwise we drop the session immediately.
  useEffect(() => {
    if (!authUser || !data) {
      return
    }

    const record = data.users[authUser.uid]

    if (!record) {
      setError('This account is not set up in the ERP. Ask an administrator to add you.')
      void signOut(getAuthOrThrow())
      return
    }

    if (record.status !== 'active') {
      setError('This account is inactive.')
      void signOut(getAuthOrThrow())
    }
  }, [authUser, data])

  // Clients and suppliers opened before system codes existed get one, oldest first, the
  // first time an admin opens the ERP; new ones get theirs when they are saved.
  useEffect(() => {
    if (!data || !currentUser || !userRoleIds(currentUser).includes('admin')) {
      return
    }

    const updates: Record<string, string> = {}
    const assign = (path: 'customers' | 'suppliers', records: Array<{ id: string; code?: string; createdAt: string }>, prefix: string) => {
      const coded = records.filter((record) => record.code)
      for (const record of records.filter((item) => !item.code).sort((left, right) => (left.createdAt ?? '').localeCompare(right.createdAt ?? ''))) {
        const code = nextPartyCode(coded, prefix)
        coded.push({ ...record, code })
        updates[`${path}/${record.id}/code`] = code
      }
    }
    assign('customers', Object.values(data.customers), CUSTOMER_CODE_PREFIX)
    assign('suppliers', Object.values(data.suppliers), SUPPLIER_CODE_PREFIX)

    if (Object.keys(updates).length > 0) {
      void update(ref(getDatabaseOrThrow(), 'erp'), updates).catch(() => undefined)
    }
  }, [currentUser, data])

  useEffect(() => {
    if (!data) {
      return
    }

    const now = Date.now()
    const overdueOrders = Object.values(data.orders).filter(
      (order) => order.due > 0 && !order.overdueNotified && !isOrderCancelled(data.settings, order) && new Date(order.paymentDueDate).getTime() < now
    )

    if (overdueOrders.length === 0) {
      return
    }

    let cancelled = false

    async function flagOverdueOrders() {
      const db = getDatabaseOrThrow()

      for (const order of overdueOrders) {
        if (cancelled) {
          return
        }

        await update(ref(db, `erp/orders/${order.id}`), { overdueNotified: true })
        await writeNotification(
          'Payment overdue',
          `${order.customerName}'s payment of ${order.due} for ${order.billNumber} is past the due date.`,
          'critical',
          ['admin', 'accountant']
        )
      }
    }

    void flagOverdueOrders()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.orders])

  async function login(identifier: string, password: string) {
    const trimmed = identifier.trim()

    if (!trimmed) {
      throw new Error('Enter your email address or phone number.')
    }

    // The server finds the account for an email or phone number and checks the password, so
    // the browser never learns which email belongs to a phone number. It also records the login.
    let response: Response
    try {
      response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: trimmed, password }),
      })
    } catch {
      throw new Error('Network error. Check your connection and try again.')
    }

    const result = (await response.json().catch(() => null)) as { token?: string; portal?: boolean; error?: string } | null
    if (!response.ok || !result?.token) {
      throw new Error(result?.error ?? 'Unable to log in.')
    }

    await signInWithCustomToken(getAuthOrThrow(), result.token)
    return { portal: result.portal === true }
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    const signedInUser = getAuthOrThrow().currentUser
    if (!signedInUser) {
      throw new Error('You need to log in first.')
    }

    const response = await fetch(isPortalUser ? '/api/portal/password' : '/api/account/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await signedInUser.getIdToken()}` },
      body: JSON.stringify({ currentPassword, newPassword }),
    })
    const result = (await response.json().catch(() => null)) as { token?: string; error?: string } | null
    if (!response.ok || !result?.token) {
      throw new Error(result?.error ?? 'Unable to change the password.')
    }

    // A new password ends the old session; carry on with a fresh one.
    await signInWithCustomToken(getAuthOrThrow(), result.token)
    await writeActivity('password_changed', 'admin', `${currentUser?.name ?? 'A user'} changed their password.`)
  }

  async function fetchLoginHistory(userId: string) {
    const signedInUser = getAuthOrThrow().currentUser
    if (!signedInUser) {
      throw new Error('You need to log in first.')
    }

    const response = await fetch(`/api/admin/users/logins?userId=${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${await signedInUser.getIdToken()}` },
    })
    const result = (await response.json().catch(() => null)) as { entries?: LoginHistoryEntry[]; error?: string } | null
    if (!response.ok) {
      throw new Error(result?.error ?? 'Unable to load the login history.')
    }
    return result?.entries ?? []
  }

  async function logout() {
    clearLegacySession()
    await signOut(getAuthOrThrow())
  }

  async function authorizedFetch<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}) {
    const signedInUser = getAuthOrThrow().currentUser
    if (!signedInUser) {
      throw new Error('You need to log in first.')
    }

    const response = await fetch(path, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${await signedInUser.getIdToken()}`,
        ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
    const result = (await response.json().catch(() => null)) as (T & { error?: string }) | null
    if (!response.ok) {
      throw new Error(result?.error ?? 'Something went wrong. Please try again.')
    }
    return result as T
  }

  /**
   * Sends the dealer or supplier a bank-style alert (portal inbox and WhatsApp) for a row just
   * added to their sheet. It runs in the background: a failed alert never undoes the entry.
   */
  function notifyTransaction(kind: PortalTransactionKind, id: string) {
    void authorizedFetch('/api/admin/portal/transaction', { method: 'POST', body: { kind, id } }).catch((reason) => {
      console.warn('Sheet alert was not sent:', reason)
    })
  }

  /** Attaches the caller's ID token so the API route can authorize the request. */
  async function callUserApi(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', payload: Record<string, unknown>) {
    const signedInUser = getAuthOrThrow().currentUser

    if (!signedInUser) {
      throw new Error('You need to log in first.')
    }

    const response = await fetch('/api/admin/users', {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await signedInUser.getIdToken()}`,
      },
      body: JSON.stringify(payload),
    })

    const result = (await response.json().catch(() => null)) as { error?: string; user?: UserRecord } | null

    if (!response.ok) {
      throw new Error(result?.error ?? 'Unable to save user.')
    }

    return result
  }

  async function writeActivity(action: string, module: string, message: string) {
    if (!currentUser) {
      return
    }

    const db = getDatabaseOrThrow()
    const activityId = createId('activity')
    await update(ref(db, 'erp/activities'), {
      [activityId]: {
        id: activityId,
        action,
        module,
        message,
        userId: currentUser.id,
        userName: currentUser.name,
        createdAt: new Date().toISOString(),
      },
    })
  }

  async function writeNotification(
    title: string,
    body: string,
    level: 'info' | 'warning' | 'critical',
    roles?: string[],
    userIds?: string[]
  ) {
    const db = getDatabaseOrThrow()
    const notificationId = createId('notification')
    await update(ref(db, 'erp/notifications'), {
      [notificationId]: {
        id: notificationId,
        title,
        body,
        level,
        read: false,
        createdAt: new Date().toISOString(),
        roles: roles || null,
        userIds: userIds?.length ? userIds : null,
      },
    })
  }

  async function saveProduct(input: ProductInput, productId?: string) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const normalized = normalizeProductInput(input)

    if (!normalized.name) {
      throw new Error('Product name is required.')
    }

    if (!normalized.sku) {
      throw new Error('SKU or model code is required.')
    }

    if (!data.warehouses[normalized.warehouseId]) {
      throw new Error('Select a valid warehouse.')
    }

    if (normalized.supplierId && !data.suppliers[normalized.supplierId]) {
      throw new Error('Selected supplier was not found.')
    }

    const db = getDatabaseOrThrow()
    const existingProduct = productId ? data.products[productId] : null
    const id = existingProduct?.id ?? createId('product')
    const now = new Date().toISOString()
    // Checked before anything is saved, so a bad split does not leave a product behind.
    const opening = !existingProduct && input.openingStock?.some((line) => line.quantity)
      ? resolveWarehouseLines(input.openingStock.filter((line) => line.quantity), data.warehouses, { positive: true })
      : []

    if (existingProduct) {
      // Stock is read-only here: it changes through Receive purchase, Transfer stock and Stock
      // adjustment, each approved. Only the product's own fields are written.
      const changes: Record<string, unknown> = { ...normalized, status: getProductStatus(existingProduct.stockQty, normalized.minStock), updatedAt: now }
      if (!existingProduct.stockByWarehouse && normalized.warehouseId !== existingProduct.warehouseId) {
        // Not migrated: its stock is counted in its main warehouse, so pin it there before that changes.
        Object.entries(warehouseStock(existingProduct)).forEach(([warehouseId, qty]) => {
          changes[`stockByWarehouse/${warehouseId}`] = qty
        })
      }
      await update(ref(db, `erp/products/${id}`), changes)
    } else {
      const product: ProductRecord = {
        id,
        ...normalized,
        stockQty: 0,
        reservedQty: 0,
        status: getProductStatus(0, normalized.minStock),
        createdAt: now,
        updatedAt: now,
      }
      await update(ref(db, 'erp/products'), { [id]: product })
    }
    const productName = normalized.name
    await writeActivity(
      existingProduct ? 'product_updated' : 'product_created',
      'inventory',
      existingProduct ? `Updated ${productName} inventory details.` : `Added ${productName} to inventory.`
    )

    await writeNotification(
      existingProduct ? 'Product details updated' : 'Product added',
      existingProduct
        ? `${productName} details were updated by ${currentUser?.name ?? 'Admin'}.`
        : `${productName} has been added to inventory by ${currentUser?.name ?? 'Admin'}.`,
      'info',
      existingProduct ? ['admin', 'store_manager'] : ['admin', 'store_manager', 'sales_person']
    )

    if (opening.length) {
      await fileStockAdjustment(
        { productId: id, reason: 'opening', lines: opening, note: 'Opening stock' },
        { id, name: productName }
      )
    }

    return id
  }

  async function deleteProduct(productId: string) {
    if (!data) {
      return
    }

    const product = data.products[productId]
    if (!product) {
      throw new Error('Product not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      [`products/${productId}`]: null,
    })
    await writeActivity('product_deleted', 'inventory', `Deleted ${product.name} from inventory.`)
    await writeNotification(
      'Product deleted',
      `${product.name} was deleted from inventory by ${currentUser?.name ?? 'Admin'}.`,
      'warning',
      ['admin', 'store_manager']
    )
  }

  async function saveWarehouse(input: WarehouseInput, warehouseId?: string) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const normalized = normalizeWarehouseInput(input)

    if (!normalized.name) {
      throw new Error('Warehouse name is required.')
    }

    if (!normalized.location) {
      throw new Error('Warehouse location is required.')
    }

    const db = getDatabaseOrThrow()
    const existingWarehouse = warehouseId ? data.warehouses[warehouseId] : null
    const id = existingWarehouse?.id ?? createId('warehouse')
    const warehouse = {
      id,
      ...normalized,
    }

    await update(ref(db, 'erp/warehouses'), { [id]: warehouse })
    await writeActivity(
      existingWarehouse ? 'warehouse_updated' : 'warehouse_created',
      'warehouse',
      existingWarehouse
        ? `Updated ${warehouse.name} warehouse details.`
        : `Added ${warehouse.name} warehouse.`
    )

    return id
  }

  /**
   * The dealer's due from their ledger, with `changes` (records about to be written, or null for
   * removed ones) applied. Saved as `customer.due` in the same update as the change.
   */
  function dueFromLedger(
    customerId: string,
    changes: { orders?: Record<string, OrderRecord | null>; entries?: Record<string, CreditLedgerEntryRecord | null> } = {}
  ) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }
    const orders = Object.values({ ...data.orders, ...changes.orders }).filter((order): order is OrderRecord => Boolean(order))
    const entries = Object.values({ ...data.creditLedgerEntries, ...changes.entries }).filter((entry): entry is CreditLedgerEntryRecord => Boolean(entry))
    return computeCustomerBalance(customerId, orders, entries)
  }

  /** Added to every update that changes a dealer's ledger; see `syncCustomerDue`. */
  function ledgerChanged(customerId: string) {
    return { [`customers/${customerId}/ledgerRev`]: increment(1) }
  }

  /**
   * Has the server recompute the dealer's due from a fresh read of their ledger, after a write
   * that bumped their `ledgerRev`. The browser never saves a due itself, so two approvals for the
   * same dealer at once cannot save a stale one. A failure leaves the write in place.
   */
  async function syncCustomerDue(customerId: string) {
    try {
      await authorizedFetch('/api/erp/recompute-due', { method: 'POST', body: { customerId } })
    } catch (reason) {
      console.warn(`The credit of dealer ${customerId} was not recomputed:`, reason)
    }
  }

  /** Adding or editing a dealer waits for both approvals; `approved` applies it (from an approved change request). */
  async function saveCustomer(input: CustomerInput, customerId?: string, options: ApplyOptions = {}) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const existingCustomer = customerId ? data.customers[customerId] : null
    const normalized = normalizeCustomerInput({
      ...input,
      leadSource: input.leadSource ?? existingCustomer?.leadSource ?? 'local-marketing',
      reminderCustomer: input.reminderCustomer ?? existingCustomer?.reminderCustomer ?? false,
      email: input.email ?? existingCustomer?.email ?? '',
      nid: input.nid ?? existingCustomer?.nid ?? '',
      tradeLicenseNo: input.tradeLicenseNo ?? existingCustomer?.tradeLicenseNo ?? '',
      nomineeName: input.nomineeName ?? existingCustomer?.nomineeName ?? '',
      nomineeNid: input.nomineeNid ?? existingCustomer?.nomineeNid ?? '',
      thana: input.thana ?? existingCustomer?.thana ?? '',
      district: input.district ?? existingCustomer?.district ?? '',
      chequeNumber: input.chequeNumber ?? existingCustomer?.chequeNumber ?? '',
      bankName: input.bankName ?? existingCustomer?.bankName ?? '',
      branchName: input.branchName ?? existingCustomer?.branchName ?? '',
      nidCopyUrl: input.nidCopyUrl ?? existingCustomer?.nidCopyUrl ?? '',
      nidCopyPublicId: input.nidCopyPublicId ?? existingCustomer?.nidCopyPublicId ?? '',
      tradeLicenseCopyUrl: input.tradeLicenseCopyUrl ?? existingCustomer?.tradeLicenseCopyUrl ?? '',
      tradeLicenseCopyPublicId: input.tradeLicenseCopyPublicId ?? existingCustomer?.tradeLicenseCopyPublicId ?? '',
      passportPhotoUrl: input.passportPhotoUrl ?? existingCustomer?.passportPhotoUrl ?? '',
      passportPhotoPublicId: input.passportPhotoPublicId ?? existingCustomer?.passportPhotoPublicId ?? '',
      bankDocumentUrl: input.bankDocumentUrl ?? existingCustomer?.bankDocumentUrl ?? '',
      bankDocumentPublicId: input.bankDocumentPublicId ?? existingCustomer?.bankDocumentPublicId ?? '',
      dealerPhotoUrl: input.dealerPhotoUrl ?? existingCustomer?.dealerPhotoUrl ?? '',
      dealerPhotoPublicId: input.dealerPhotoPublicId ?? existingCustomer?.dealerPhotoPublicId ?? '',
      signatureUrl: input.signatureUrl ?? existingCustomer?.signatureUrl ?? '',
      signaturePublicId: input.signaturePublicId ?? existingCustomer?.signaturePublicId ?? '',
      extraPhotos: input.extraPhotos ?? existingCustomer?.extraPhotos ?? {},
      zoneId: input.zoneId ?? existingCustomer?.zoneId ?? '',
      creditLimit: input.creditLimit ?? existingCustomer?.creditLimit ?? 0,
      depotId: input.depotId ?? existingCustomer?.depotId ?? '',
    })

    if (!normalized.name) {
      throw new Error('Customer name is required.')
    }

    if (!normalized.phone) {
      throw new Error('Customer phone number is required.')
    }

    if (!options.approved) {
      await requestChange('customer', existingCustomer ? 'update' : 'create', existingCustomer?.id ?? '', normalized.name, input)
      return ''
    }

    const db = getDatabaseOrThrow()
    const id = existingCustomer?.id ?? createId('customer')
    const now = new Date().toISOString()
    const createdAt = existingCustomer?.createdAt ?? now

    // The opening due is a line on the dealer's sheet; leaving the field out keeps the current one.
    const openingId = openingDueEntryId(id)
    const currentOpening = data.creditLedgerEntries[openingId]
    const openingDue = Math.max(input.openingDue ?? currentOpening?.credit ?? 0, 0)
    const openingEntry: CreditLedgerEntryRecord | null =
      openingDue > 0
        ? {
            id: openingId,
            customerId: id,
            customerName: normalized.name,
            date: createdAt,
            particulars: 'Opening credit',
            qty: 0,
            unitPrice: 0,
            debit: 0,
            credit: openingDue,
            kind: 'opening',
            createdAt: currentOpening?.createdAt ?? now,
          }
        : null

    const customer = {
      id,
      code: existingCustomer?.code || nextPartyCode(Object.values(data.customers), CUSTOMER_CODE_PREFIX),
      ...normalized,
      // A new dealer's sheet only holds the opening due; an existing dealer's due is left to the server.
      ...(existingCustomer ? {} : { due: openingEntry?.credit ?? 0 }),
      createdAt,
      updatedAt: now,
    }

    // Field by field, so the due, commitments and prices saved meanwhile are kept.
    const openingChanged = (openingEntry?.credit ?? 0) !== (currentOpening?.credit ?? 0)
    await update(ref(db, 'erp'), {
      ...options.alsoWrite,
      ...Object.fromEntries(Object.entries(customer).map(([field, value]) => [`customers/${id}/${field}`, value])),
      ...(openingEntry || currentOpening ? { [`creditLedgerEntries/${openingId}`]: openingEntry } : {}),
      ...(existingCustomer && openingChanged ? ledgerChanged(id) : {}),
    })
    if (existingCustomer && openingChanged) {
      await syncCustomerDue(id)
    }
    await writeActivity(
      existingCustomer ? 'customer_updated' : 'customer_created',
      'customers',
      existingCustomer ? `Updated ${customer.name} CRM details.` : `Added customer ${customer.name} (${customer.code}).`
    )

    return id
  }

  async function deleteCustomer(customerId: string, options: ApplyOptions = {}) {
    if (!data) {
      return
    }

    const customer = data.customers[customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }

    const hasOrders = Object.values(data.orders).some((order) => order.customerId === customerId)
    if (hasOrders) {
      throw new Error('Customers with purchase history cannot be deleted.')
    }

    if (!options.approved) {
      await requestChange('customer', 'delete', customerId, customer.name)
      return
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      ...options.alsoWrite,
      [`customers/${customerId}`]: null,
      [`creditLedgerEntries/${openingDueEntryId(customerId)}`]: null,
    })
    await writeActivity('customer_deleted', 'customers', `Deleted customer ${customer.name}.`)
  }

  async function saveCustomerCommitment(customerId: string, input: CustomerCommitmentInput, commitmentId?: string) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const customer = data.customers[customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }

    const note = input.note.trim()
    if (!note) {
      throw new Error('Commitment details are required.')
    }

    const existing = commitmentId ? customer.commitments?.[commitmentId] : undefined
    // A zone in charge may only add commitments for their own zone's clients, and each one
    // waits for the Authorizer and then the Chairman before it counts.
    if (zoneViewOnly) {
      if (existing) {
        throw new Error('You can only add new commitments. Changes are not allowed.')
      }
      if (!visibleData?.customers[customerId]) {
        throw new Error('You can only add commitments for the clients of your zone.')
      }
    }
    const id = existing?.id ?? createId('commitment')
    const now = new Date().toISOString()
    const commitment: CustomerCommitment = {
      ...existing,
      id,
      note,
      dueDate: input.dueDate ?? existing?.dueDate ?? '',
      status: input.status ?? existing?.status ?? 'pending',
      approvalStage: existing ? existing.approvalStage ?? 'approved' : zoneViewOnly ? 'authorizer' : 'approved',
      showOnPdf: input.showOnPdf ?? existing?.showOnPdf ?? true,
      imageUrl: input.imageUrl ?? existing?.imageUrl ?? '',
      imagePublicId: input.imagePublicId ?? existing?.imagePublicId ?? '',
      createdBy: existing?.createdBy ?? currentUser?.name ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/customers/${customerId}/commitments`), { [id]: commitment })
    await writeActivity(
      existing ? 'customer_commitment_updated' : 'customer_commitment_created',
      'customers',
      existing
        ? `Updated a commitment for ${customer.name}.`
        : `Added a commitment for ${customer.name}: ${note}`
    )
    if (commitment.approvalStage === 'authorizer') {
      await writeNotification(
        'Commitment waiting for authorization',
        `${currentUser?.name ?? 'A zone in charge'} made a commitment to ${customer.name}: ${note}. Submit it to the Chairman or reject it from the client's details.`,
        'warning',
        stageRoles('authorizer')
      )
    }
  }

  async function reviewCustomerCommitment(customerId: string, commitmentId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      throw new Error('You need to log in before reviewing commitments.')
    }

    const customer = data.customers[customerId]
    const existing = customer?.commitments?.[commitmentId]
    if (!customer || !existing) {
      throw new Error('Commitment not found.')
    }

    const stage = existing.approvalStage
    if (stage !== 'authorizer' && stage !== 'chairman') {
      throw new Error('This commitment has already been reviewed.')
    }
    if (!canActAtStage(data, currentUser, stage)) {
      throw new Error(stage === 'authorizer' ? 'Only the Authorizer can review this commitment.' : 'Only the Chairman can approve this commitment.')
    }
    // The Authorizer only reviews the clients of the zones they are assigned.
    if (!visibleData?.customers[customerId]) {
      throw new Error('This client is not in your zone.')
    }

    const now = new Date().toISOString()
    const reviewer = currentUser.name
    const changes: Partial<CustomerCommitment> =
      decision === 'reject'
        ? { approvalStage: 'rejected', rejectedBy: reviewer, rejectedAt: now }
        : stage === 'authorizer'
          ? { approvalStage: 'chairman', authorizedBy: reviewer, authorizedAt: now }
          : { approvalStage: 'approved', approvedBy: reviewer, approvedAt: now }

    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/customers/${customerId}/commitments/${commitmentId}`), { ...changes, updatedAt: now })

    const action =
      decision === 'reject' ? 'Rejected' : stage === 'authorizer' ? 'Submitted to the Chairman' : 'Approved'
    await writeActivity('customer_commitment_reviewed', 'customers', `${action} a commitment for ${customer.name}: ${existing.note}`)
    if (decision === 'approve' && stage === 'authorizer') {
      await writeNotification(
        'Commitment waiting for approval',
        `${reviewer} submitted a commitment to ${customer.name} for your approval: ${existing.note}`,
        'warning',
        stageRoles('chairman')
      )
    }
  }

  async function deleteCustomerCommitment(customerId: string, commitmentId: string) {
    if (!data) {
      return
    }

    const customer = data.customers[customerId]
    if (!customer?.commitments?.[commitmentId]) {
      throw new Error('Commitment not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/customers/${customerId}/commitments`), { [commitmentId]: null })
    await writeActivity('customer_commitment_deleted', 'customers', `Removed a commitment for ${customer.name}.`)
  }

  async function saveZone(input: ZoneInput, zoneId?: string) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const name = input.name.trim()
    if (!name) {
      throw new Error('Zone name is required.')
    }

    const existingZone = zoneId ? data.zones[zoneId] : null
    const duplicate = Object.values(data.zones).find(
      (zone) => zone.id !== existingZone?.id && zone.name.trim().toLowerCase() === name.toLowerCase()
    )
    if (duplicate) {
      throw new Error(`A zone named ${duplicate.name} already exists.`)
    }

    const id = existingZone?.id ?? createId('zone')
    const now = new Date().toISOString()
    const zone: ZoneRecord = {
      id,
      name,
      thanas: Array.from(
        new Map(
          (input.thanas ?? existingZone?.thanas ?? []).map((area) => [`${area.district}|${area.thana}`, area])
        ).values()
      ),
      districts: Array.from(new Set(input.districts ?? existingZone?.districts ?? [])),
      managerIds: Array.from(new Set(input.managerIds ?? existingZone?.managerIds ?? [])),
      ...(existingZone?.priceExcludedCustomerIds ? { priceExcludedCustomerIds: existingZone.priceExcludedCustomerIds } : {}),
      createdAt: existingZone?.createdAt ?? now,
      updatedAt: now,
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/zones'), { [id]: zone })
    await writeActivity(
      existingZone ? 'zone_updated' : 'zone_created',
      'zones',
      existingZone ? `Updated ${zone.name} zone.` : `Added ${zone.name} zone.`
    )

    return id
  }

  async function deleteZone(zoneId: string) {
    if (!data) {
      return
    }

    const zone = data.zones[zoneId]
    if (!zone) {
      throw new Error('Zone not found.')
    }

    // Dealers pinned to this zone are left without one.
    const updates: Record<string, null | string> = { [`zones/${zoneId}`]: null }
    for (const customer of Object.values(data.customers)) {
      if (customer.zoneId === zoneId) {
        updates[`customers/${customer.id}/zoneId`] = ''
      }
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), updates)
    await writeActivity('zone_deleted', 'zones', `Deleted ${zone.name} zone.`)
  }

  async function saveDepot(input: DepotInput, depotId?: string) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const name = input.name.trim()
    if (!name) {
      throw new Error('Depot name is required.')
    }
    const ownerName = input.ownerName.trim()
    if (!ownerName) {
      throw new Error('Depot owner name is required.')
    }
    const phone = input.phone.trim()
    if (!phone) {
      throw new Error('Depot phone number is required.')
    }

    const existingDepot = depotId ? data.depots[depotId] : null
    const duplicate = Object.values(data.depots).find(
      (depot) => depot.id !== existingDepot?.id && depot.name.trim().toLowerCase() === name.toLowerCase()
    )
    if (duplicate) {
      throw new Error(`A depot named ${duplicate.name} already exists.`)
    }

    const id = existingDepot?.id ?? createId('depot')
    const address = input.address?.trim() ?? ''
    // The depot's dealers get their deliveries from its own warehouse, kept in step with the depot.
    const warehouseId = existingDepot?.warehouseId && data.warehouses[existingDepot.warehouseId] ? existingDepot.warehouseId : createId('warehouse')
    const now = new Date().toISOString()
    const depot: DepotRecord = {
      id,
      name,
      ownerName,
      phone,
      address,
      zoneId: input.zoneId ?? existingDepot?.zoneId ?? '',
      ownerUserId: input.ownerUserId ?? existingDepot?.ownerUserId ?? '',
      warehouseId,
      ...(existingDepot?.prices ? { prices: existingDepot.prices } : {}),
      notes: input.notes?.trim() ?? existingDepot?.notes ?? '',
      createdAt: existingDepot?.createdAt ?? now,
      updatedAt: now,
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      [`depots/${id}`]: depot,
      [`warehouses/${warehouseId}`]: { id: warehouseId, name: `${name} Depot`, location: address },
    })
    await writeActivity(
      existingDepot ? 'depot_updated' : 'depot_created',
      'customers',
      existingDepot ? `Updated ${depot.name} depot.` : `Added ${depot.name} depot owned by ${depot.ownerName}.`
    )

    return id
  }

  async function deleteDepot(depotId: string) {
    if (!data) {
      return
    }

    const depot = data.depots[depotId]
    if (!depot) {
      throw new Error('Depot not found.')
    }

    // Its dealers go back to ordinary dealers. The warehouse stays, since deliveries and stock may point at it.
    const updates: Record<string, null | string> = { [`depots/${depotId}`]: null }
    for (const customer of Object.values(data.customers)) {
      if (customer.depotId === depotId) {
        updates[`customers/${customer.id}/depotId`] = ''
      }
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), updates)
    await writeActivity('depot_deleted', 'customers', `Deleted ${depot.name} depot.`)
  }

  async function setDealersDepot(customerIds: string[], depotId: string) {
    if (!data) {
      return
    }

    const depot = depotId ? data.depots[depotId] : null
    if (depotId && !depot) {
      throw new Error('Save the depot before adding dealers to it.')
    }

    const now = new Date().toISOString()
    const updates: Record<string, string> = {}
    const names: string[] = []
    for (const customerId of customerIds) {
      const customer = data.customers[customerId]
      if (!customer) continue
      updates[`customers/${customerId}/depotId`] = depotId
      updates[`customers/${customerId}/updatedAt`] = now
      names.push(customer.name)
    }
    if (!names.length) {
      throw new Error('Select at least one dealer.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), updates)
    await writeActivity(
      depot ? 'depot_dealers_added' : 'depot_dealers_removed',
      'customers',
      depot ? `Added ${names.join(', ')} to ${depot.name} depot.` : `Took ${names.join(', ')} out of their depot.`
    )
  }

  async function saveDepotPrices(depotId: string, prices: Record<string, number | null>) {
    const depot = data?.depots[depotId]
    if (!depot) {
      throw new Error('Depot not found.')
    }

    const now = new Date().toISOString()
    const updates: Record<string, number | string | null> = {}
    Object.entries(prices).forEach(([productId, price]) => {
      if (!data.products[productId]) return
      // An unchanged price keeps its date, so re-saving a depot does not jump it ahead of the quantity prices.
      const before = depot.prices?.[productId]
      if (price === before || (price === null && before === undefined)) return
      updates[`depots/${depotId}/prices/${productId}`] = price === null ? null : Math.max(price, 0)
      updates[`depots/${depotId}/pricesUpdatedAt/${productId}`] = price === null ? null : now
    })
    if (!Object.keys(updates).length) return

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), updates)
    await writeActivity('depot_prices_updated', 'inventory', `Updated product prices for ${depot.name} depot.`)
  }

  /** Adding or editing a supplier waits for both approvals; `approved` applies it (from an approved change request). */
  async function saveSupplier(input: SupplierInput, supplierId?: string, options: ApplyOptions = {}) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const existingSupplier = supplierId ? data.suppliers[supplierId] : null
    const normalized = normalizeSupplierInput(input, existingSupplier)

    if (!normalized.name) {
      throw new Error('Supplier name is required.')
    }

    if (!normalized.phone) {
      throw new Error('Supplier phone number is required.')
    }

    if (!options.approved) {
      await requestChange('supplier', existingSupplier ? 'update' : 'create', existingSupplier?.id ?? '', normalized.name, input)
      return ''
    }

    const db = getDatabaseOrThrow()
    const id = existingSupplier?.id ?? createId('supplier')
    const now = new Date().toISOString()
    const supplier = {
      id,
      code: existingSupplier?.code || nextPartyCode(Object.values(data.suppliers), SUPPLIER_CODE_PREFIX),
      ...normalized,
      createdAt: existingSupplier?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(db, 'erp'), { ...options.alsoWrite, [`suppliers/${id}`]: supplier })
    await writeActivity(
      existingSupplier ? 'supplier_updated' : 'supplier_created',
      'suppliers',
      existingSupplier
        ? `Updated ${supplier.name} supplier and import details.`
        : `Added supplier ${supplier.name} (${supplier.code}).`
    )

    return id
  }

  async function deleteSupplier(supplierId: string, options: ApplyOptions = {}) {
    if (!data) {
      return
    }

    const supplier = data.suppliers[supplierId]
    if (!supplier) {
      throw new Error('Supplier not found.')
    }

    const hasProducts = Object.values(data.products).some((product) => product.supplierId === supplierId)
    const hasPurchases = Object.values(data.purchases).some((purchase) => purchase.supplierId === supplierId)
    if (hasProducts || hasPurchases) {
      throw new Error('Suppliers with product or purchase history cannot be deleted.')
    }

    if (!options.approved) {
      await requestChange('supplier', 'delete', supplierId, supplier.name)
      return
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      ...options.alsoWrite,
      [`suppliers/${supplierId}`]: null,
    })
    await writeActivity('supplier_deleted', 'suppliers', `Deleted supplier ${supplier.name}.`)
  }

  async function deleteWarehouse(warehouseId: string) {
    if (!data) {
      return
    }

    const warehouse = data.warehouses[warehouseId]
    if (!warehouse) {
      throw new Error('Warehouse not found.')
    }

    const stocked = Object.values(data.products).filter((product) => stockInWarehouse(product, warehouseId) !== 0)
    if (stocked.length > 0) {
      throw new Error(`Transfer the stock out of this warehouse first (${stocked.map((product) => product.name).join(', ')}).`)
    }
    const assignedProducts = Object.values(data.products).filter((product) => product.warehouseId === warehouseId)
    if (assignedProducts.length > 0) {
      throw new Error('Give the products whose main warehouse this is another main warehouse before removing it.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      [`warehouses/${warehouseId}`]: null,
    })
    await writeActivity('warehouse_deleted', 'warehouse', `Deleted ${warehouse.name} warehouse.`)
  }

  /** A Receive purchase (stock in) waits for the Authorizer and the Chairman; stock and the supplier's balance change on final approval. */
  async function recordPurchase(input: PurchaseInput) {
    if (!data || !currentUser) {
      return
    }

    const product = data.products[input.productId]
    const supplier = data.suppliers[input.supplierId]
    if (!product || !supplier) {
      throw new Error('Product or supplier not found.')
    }
    if (!(input.quantity > 0)) {
      throw new Error('Quantity must be greater than zero.')
    }
    if (input.unitCost < 0) {
      throw new Error('Unit cost cannot be negative.')
    }
    const allocations = resolveWarehouseLines(input.allocations, data.warehouses, { positive: true, total: input.quantity })

    const id = createId('purchase_request')
    const now = new Date().toISOString()
    const request: PurchaseRequestRecord = {
      id,
      productId: product.id,
      productName: product.name,
      supplierId: supplier.id,
      supplierName: supplier.name,
      quantity: input.quantity,
      unitCost: input.unitCost,
      currency: input.currency,
      total: input.quantity * input.unitCost,
      date: input.date?.trim() || now,
      allocations,
      status: 'pending',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/purchaseRequests'), { [id]: request })

    await writeActivity('purchase_submitted', 'inventory', `Submitted a purchase of ${input.quantity} ${product.name} from ${supplier.name} for approval.`)
    await writeNotification(
      'Purchase awaiting the Authorizer',
      `${currentUser.name} entered ${input.quantity} units of ${product.name} received from ${supplier.name}.`,
      'info',
      [...stageRoles('authorizer'), 'store_manager']
    )
  }

  async function reviewPurchaseRequest(requestId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }

    const request = data.purchaseRequests[requestId]
    if (!request) {
      throw new Error('Purchase not found.')
    }
    const product = data.products[request.productId]
    if (decision === 'approve' && request.authorizedAt && (!product || !data.suppliers[request.supplierId])) {
      throw new Error('The product or supplier no longer exists. Reject the purchase instead.')
    }

    let purchaseId = ''
    const outcome = await reviewAtStage({
      section: 'purchaseRequests',
      id: requestId,
      record: request,
      noun: 'purchase',
      what: `the purchase of ${request.quantity} ${request.productName} from ${request.supplierName}`,
      decision,
      // The stock comes in, and the purchase lands on the supplier's sheet on its received date.
      post: async (approval) => {
        purchaseId = createId('purchase')
        // Requests from before stock was kept per warehouse go into the product's main warehouse.
        const allocations = request.allocations?.length
          ? request.allocations
          : [{ warehouseId: product.warehouseId, warehouseName: data.warehouses[product.warehouseId]?.name ?? '', quantity: request.quantity }]
        const missing = allocations.find((line) => !data.warehouses[line.warehouseId])
        if (missing) {
          throw new Error(`${missing.warehouseName || 'A warehouse of this purchase'} no longer exists. Reject the purchase instead.`)
        }
        const moveRef = { kind: 'purchase' as const, id: purchaseId, label: `${request.productName} from ${request.supplierName}` }
        const { updates: stockUpdates, after, movements } = planStockMoves(
          data.products,
          allocations.map((line) => stockMove('purchase', product.id, line.quantity, { warehouseId: line.warehouseId, date: request.date, ref: moveRef })),
          { now: new Date().toISOString(), warehouses: data.warehouses, by: stockBy() }
        )
        await update(ref(getDatabaseOrThrow()), withStockHistory({
          ...approval,
          ...stockUpdates,
          [`purchases/${purchaseId}`]: {
            id: purchaseId,
            productId: request.productId,
            productName: request.productName,
            supplierId: request.supplierId,
            supplierName: request.supplierName,
            quantity: request.quantity,
            unitCost: request.unitCost,
            currency: request.currency,
            total: request.total,
            status: 'received',
            stockBefore: product.stockQty,
            stockAfter: after.get(product.id)?.stockQty ?? product.stockQty + request.quantity,
            allocations,
            requestId,
            createdAt: request.date,
          },
          [`purchaseRequests/${requestId}/purchaseId`]: purchaseId,
          [`products/${product.id}/purchasePrice`]: request.unitCost,
        }, movements))
      },
    })
    if (outcome === 'authorized') return

    if (purchaseId) notifyTransaction('purchase', purchaseId)
    await writeAuditEntry({
      kind: 'purchase',
      refId: purchaseId || requestId,
      decision: outcome,
      party: request.supplierName,
      summary: [`${request.productName} × ${request.quantity}`, request.authorizedByName && `Authorized by ${request.authorizedByName}`].filter(Boolean).join(' · '),
      amount: request.total,
      submittedByName: request.submittedByName,
      submittedByRole: roleNameOf(request.submittedById),
      submittedAt: request.createdAt,
    })
  }

  function requireStockEdit() {
    if (!hasPermissionCheck(data, currentUser, 'inventory.edit')) {
      throw new Error('You do not have permission to move or adjust stock.')
    }
  }

  /** Moving stock between warehouses waits for the Authorizer and the Chairman; nothing moves before the final approval. */
  async function submitStockTransfer(input: StockTransferInput) {
    if (!data || !currentUser) {
      return
    }
    requireStockEdit()
    const product = data.products[input.productId]
    if (!product) {
      throw new Error('Product not found.')
    }
    const from = data.warehouses[input.fromWarehouseId]
    const to = data.warehouses[input.toWarehouseId]
    if (!from || !to) {
      throw new Error('Choose the warehouse to move from and the one to move to.')
    }
    if (from.id === to.id) {
      throw new Error('Choose two different warehouses.')
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error('Enter a whole quantity above zero.')
    }
    const available = stockInWarehouse(product, from.id)
    if (available < input.quantity) {
      throw new Error(`Only ${available} of ${product.name} in ${from.name}.`)
    }

    const id = createId('stock_transfer')
    const now = new Date().toISOString()
    const transfer: StockTransferRecord = {
      id,
      productId: product.id,
      productName: product.name,
      fromWarehouseId: from.id,
      fromWarehouseName: from.name,
      toWarehouseId: to.id,
      toWarehouseName: to.name,
      quantity: input.quantity,
      date: input.date?.trim() || now,
      note: input.note?.trim() ?? '',
      status: 'pending',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/stockTransfers'), { [id]: transfer })
    await writeActivity('stock_transfer_submitted', 'inventory', `Submitted a transfer of ${input.quantity} ${product.name} from ${from.name} to ${to.name} for approval.`)
    await writeNotification(
      'Stock transfer awaiting the Authorizer',
      `${currentUser.name} asked to move ${input.quantity} ${product.name} from ${from.name} to ${to.name}.`,
      'info',
      [...stageRoles('authorizer'), 'store_manager']
    )
  }

  async function reviewStockTransfer(transferId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }
    const transfer = data.stockTransfers[transferId]
    if (!transfer) {
      throw new Error('Transfer not found.')
    }
    const what = `the transfer of ${transfer.quantity} ${transfer.productName} from ${transfer.fromWarehouseName} to ${transfer.toWarehouseName}`
    const outcome = await reviewAtStage({
      section: 'stockTransfers',
      id: transferId,
      record: transfer,
      noun: 'transfer',
      what,
      decision,
      post: async (approval) => {
        if (!data.products[transfer.productId] || !data.warehouses[transfer.fromWarehouseId] || !data.warehouses[transfer.toWarehouseId]) {
          throw new Error('The product or one of the warehouses no longer exists. Reject the transfer instead.')
        }
        const moveRef = { kind: 'transfer' as const, id: transferId, label: `${transfer.fromWarehouseName} → ${transfer.toWarehouseName}` }
        // Checked again here: the stock in the warehouse it leaves may have changed since it was entered.
        const { updates, movements } = planStockMoves(
          data.products,
          [
            stockMove('transfer_out', transfer.productId, transfer.quantity, { warehouseId: transfer.fromWarehouseId, date: transfer.date, ref: moveRef }),
            stockMove('transfer_in', transfer.productId, transfer.quantity, { warehouseId: transfer.toWarehouseId, date: transfer.date, ref: moveRef }),
          ],
          { now: new Date().toISOString(), warehouses: data.warehouses, by: stockBy() }
        )
        await update(ref(getDatabaseOrThrow()), withStockHistory({ ...approval, ...updates }, movements))
      },
    })
    if (outcome === 'authorized') return

    await writeAuditEntry({
      kind: 'stock_transfer',
      refId: transferId,
      decision: outcome,
      party: `${transfer.fromWarehouseName} → ${transfer.toWarehouseName}`,
      summary: [`${transfer.productName} × ${transfer.quantity}`, transfer.note, transfer.authorizedByName && `Authorized by ${transfer.authorizedByName}`].filter(Boolean).join(' · '),
      amount: 0,
      submittedByName: transfer.submittedByName,
      submittedByRole: roleNameOf(transfer.submittedById),
      submittedAt: transfer.createdAt,
    })
  }

  /** Files a stock adjustment for approval; `product` names a product that may not be in `data` yet (a new product's opening stock). */
  async function fileStockAdjustment(input: StockAdjustmentInput, product: { id: string; name: string }) {
    if (!data || !currentUser) {
      return
    }
    const opening = input.reason === 'opening'
    const lines = resolveWarehouseLines(input.lines, data.warehouses, { positive: opening })
    if (!opening && lines.length !== 1) {
      throw new Error('An adjustment is for one warehouse.')
    }
    const existing = data.products[product.id]
    lines.forEach((line) => {
      const inWarehouse = existing ? stockInWarehouse(existing, line.warehouseId) : 0
      if (line.quantity < 0 && inWarehouse + line.quantity < 0) {
        throw new Error(`Only ${inWarehouse} of ${product.name} in ${line.warehouseName}.`)
      }
    })
    if (!opening && !input.note?.trim()) {
      throw new Error('Add a note saying why the stock is adjusted.')
    }

    const id = createId('stock_adjustment')
    const now = new Date().toISOString()
    const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
    const adjustment: StockAdjustmentRecord = {
      id,
      productId: product.id,
      productName: product.name,
      reason: input.reason,
      lines,
      quantity,
      note: input.note?.trim() ?? '',
      date: input.date?.trim() || now,
      status: 'pending',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/stockAdjustments'), { [id]: adjustment })
    const change = `${quantity > 0 ? '+' : ''}${quantity} ${product.name}`
    await writeActivity('stock_adjustment_submitted', 'inventory', `Submitted ${opening ? 'opening stock' : 'a stock adjustment'} of ${change} for approval.`)
    await writeNotification(
      opening ? 'Opening stock awaiting the Authorizer' : 'Stock adjustment awaiting the Authorizer',
      `${currentUser.name} entered ${opening ? 'opening stock' : 'a stock adjustment'} of ${change} (${lines.map((line) => line.warehouseName).join(', ')}).`,
      'info',
      [...stageRoles('authorizer'), 'store_manager']
    )
  }

  async function submitStockAdjustment(input: StockAdjustmentInput) {
    requireStockEdit()
    const product = data?.products[input.productId]
    if (!product) {
      throw new Error('Product not found.')
    }
    await fileStockAdjustment(input, product)
  }

  async function reviewStockAdjustment(adjustmentId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }
    const adjustment = data.stockAdjustments[adjustmentId]
    if (!adjustment) {
      throw new Error('Adjustment not found.')
    }
    const label = STOCK_ADJUSTMENT_REASONS[adjustment.reason] ?? 'Stock adjustment'
    const outcome = await reviewAtStage({
      section: 'stockAdjustments',
      id: adjustmentId,
      record: adjustment,
      noun: 'adjustment',
      what: `the ${label.toLowerCase()} of ${adjustment.quantity > 0 ? '+' : ''}${adjustment.quantity} ${adjustment.productName}`,
      decision,
      post: async (approval) => {
        if (!data.products[adjustment.productId] || adjustment.lines.some((line) => !data.warehouses[line.warehouseId])) {
          throw new Error('The product or its warehouse no longer exists. Reject the adjustment instead.')
        }
        const moveRef = { kind: 'adjustment' as const, id: adjustmentId, label }
        const kind = adjustment.reason === 'opening' ? 'opening' : 'adjustment'
        const { updates, movements } = planStockMoves(
          data.products,
          adjustment.lines.map((line) =>
            stockMove(kind, adjustment.productId, line.quantity, { warehouseId: line.warehouseId, date: adjustment.date, ref: moveRef, reason: adjustment.reason })
          ),
          { now: new Date().toISOString(), warehouses: data.warehouses, by: stockBy() }
        )
        await update(ref(getDatabaseOrThrow()), withStockHistory({ ...approval, ...updates }, movements))
      },
    })
    if (outcome === 'authorized') return

    await writeAuditEntry({
      kind: 'stock_adjustment',
      refId: adjustmentId,
      decision: outcome,
      party: adjustment.lines.map((line) => line.warehouseName).join(', '),
      summary: [
        `${label}: ${adjustment.productName} ${adjustment.quantity > 0 ? '+' : ''}${adjustment.quantity}`,
        adjustment.note,
        adjustment.authorizedByName && `Authorized by ${adjustment.authorizedByName}`,
      ]
        .filter(Boolean)
        .join(' · '),
      amount: 0,
      submittedByName: adjustment.submittedByName,
      submittedByRole: roleNameOf(adjustment.submittedById),
      submittedAt: adjustment.createdAt,
    })
  }

  /**
   * Posts an order: stock, the dealer's sheet and due. Only the final approval of an order request
   * calls this; `seller` books it under the staff member who submitted the request.
   */
  async function createOrder(
    input: OrderInput,
    seller?: { id: string; name: string },
    /** More writes for the same update, given the new order's id (the request's approval). */
    alsoWrite?: (orderId: string) => Record<string, unknown>
  ) {
    if (!data || !currentUser) {
      return
    }
    const salesPerson = seller ?? currentUser

    const db = getDatabaseOrThrow()
    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }

    if (!input.items.length) {
      throw new Error('Add at least one product.')
    }

    const requestedByProduct = new Map<string, number>()
    const orderItems = input.items.map((item) => {
      const product = data.products[item.productId]
      if (!product) throw new Error('Product not found.')
      if (item.quantity <= 0) throw new Error(`Quantity for ${product.name} must be greater than zero.`)
      if (item.unitPrice < 0) throw new Error(`Price for ${product.name} cannot be negative.`)
      requestedByProduct.set(product.id, (requestedByProduct.get(product.id) ?? 0) + item.quantity)
      return {
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        purchasePrice: product.purchasePrice,
        ...(item.quantityPrice && (item.tierMinQty ?? 0) > 1 ? { quantityPrice: true, tierMinQty: item.tierMinQty } : {}),
        ...(item.cashPrice ? { cashPrice: true } : {}),
      }
    })

    requestedByProduct.forEach((quantity, productId) => {
      const product = data.products[productId]
      if (product.stockQty < quantity) throw new Error(`Insufficient stock for ${product.name}.`)
    })

    const subtotal = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    const discount = Math.min(Math.max(input.discount ?? 0, 0), subtotal)
    const total = subtotal - discount
    if (input.paid < 0) {
      throw new Error('Debit amount cannot be negative.')
    }

    const orderId = createId('order')
    const paid = Math.min(Math.max(input.paid, 0), total)
    const due = total - paid

    const creditLimit = customer.creditLimit ?? 0
    const overCreditLimit = creditLimit > 0 && receivableOf(dueFromLedger(customer.id)) + due > creditLimit
    if (overCreditLimit && data.settings.blockOverLimitOrders) {
      throw new Error(`This order takes ${customer.name} over their credit limit, and over-limit orders are blocked.`)
    }

    const employee = input.employeeId ? data.employees[input.employeeId] : null
    if (input.employeeId && !employee) {
      throw new Error('Employee not found.')
    }
    const now = new Date().toISOString()
    const orderDate = input.orderDate?.trim() || now
    const defaultDueDate = new Date(orderDate)
    defaultDueDate.setDate(defaultDueDate.getDate() + 15)
    // Printed on the invoice as Previous due / Total due; stored once, so it never moves afterwards.
    const previousDue = customerBalanceBefore(customer.id, orderDate, orderId, toArray(data.orders), toArray(data.creditLedgerEntries))
    // The order keeps the dealer's zone as it is now; a dealer without a zone leaves it unset.
    const zones = toArray(data.zones)
    const zone = resolveCustomerZone(customer, zones)
    const orderZone = zone
      ? { zoneId: zone.id, zoneName: zone.name, subZoneKey: subZoneKey(customer, zones), subZoneName: customer.thana?.trim() ?? '' }
      : {}

    const order: OrderRecord = {
        id: orderId,
        billNumber: input.billNumber?.trim() || `INV-${Date.now().toString().slice(-8)}`,
        customerId: customer.id,
        customerName: customer.name,
        salesPersonId: salesPerson.id,
        salesPersonName: salesPerson.name,
        status: 'pending',
        paymentStatus: due === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
        total,
        subtotal,
        discount,
        paid,
        due,
        previousDue,
        totalDueAfter: previousDue + due,
        ...orderZone,
        deliveryDate: input.deliveryDate,
        paymentDueDate: input.paymentDueDate?.trim() || defaultDueDate.toISOString(),
        dueReference: due > 0 ? input.dueReference || 'owner' : '',
        overdueNotified: false,
        employeeId: employee?.id ?? '',
        employeeName: employee?.name ?? '',
        courierName: input.courierName?.trim() ?? '',
        overCreditLimit,
        saleType: input.saleType === 'cash' ? 'cash' : 'credit',
        // Held against the products' totals; it leaves a warehouse when the delivery is posted.
        stockState: 'reserved',
        createdAt: orderDate,
        items: orderItems,
    }
    // Counted on the server, so two orders approved at once both come off the stock.
    const { updates: stockUpdates, after: stockAfter } = planStockMoves(
      data.products,
      orderStockMoves(order, 'reserve', orderDate),
      { now, warehouses: data.warehouses, by: stockBy() }
    )
    const updates: Record<string, unknown> = {
      ...alsoWrite?.(orderId),
      [`orders/${orderId}`]: order,
      ...ledgerChanged(customer.id),
      ...stockUpdates,
    }

    await update(ref(db, 'erp'), updates)
    await syncCustomerDue(customer.id)
    notifyTransaction('order', orderId)

    await writeActivity('order_created', 'sales', `Created order for ${customer.name} with ${orderItems.length} product line(s).`)
    await writeNotification(
      'New sales order',
      `Order ${orderId} created for ${customer.name} by ${currentUser?.name ?? 'Admin'}. Awaiting fulfillment.`,
      'info',
      ['admin', 'sales_person', 'accountant']
    )

    if (overCreditLimit) {
      await writeNotification(
        'Over-limit order',
        `Order for ${customer.name} went over their credit limit of ${creditLimit.toLocaleString()} (submitted by ${currentUser.name}).`,
        'warning',
        ['admin', 'accountant']
      )
    }

    for (const productId of requestedByProduct.keys()) {
      const product = data.products[productId]
      const nextStock = stockAfter.get(productId)?.stockQty ?? product.stockQty
      if (nextStock > product.minStock) continue
      await writeNotification(
        'Low stock alert',
        `${product.name} needs replenishment after the latest sale (${nextStock}/${product.minStock}).`,
        'warning',
        ['admin', 'store_manager']
      )
    }

    return orderId
  }

  async function setCustomerCreditLimit(customerId: string, creditLimit: number) {
    if (!data?.customers[customerId]) {
      throw new Error('Customer not found.')
    }

    const db = getDatabaseOrThrow()
    const customer = data.customers[customerId]
    const limit = Math.max(Number.isFinite(creditLimit) ? creditLimit : 0, 0)
    await update(ref(db, `erp/customers/${customerId}`), { creditLimit: limit, updatedAt: new Date().toISOString() })
    await writeActivity('customer_credit_limit', 'customers', `Set ${customer.name}'s credit limit to ${limit.toLocaleString()}.`)
  }

  async function saveZonePrices(zoneId: string, prices: Record<string, number | null>) {
    if (!data?.zones[zoneId]) {
      throw new Error('Zone not found.')
    }

    const db = getDatabaseOrThrow()
    const now = new Date().toISOString()
    const updates: Record<string, number | string | null> = {}
    Object.entries(prices).forEach(([productId, price]) => {
      const product = data.products[productId]
      if (!product) return
      // An unchanged price keeps its date, so re-saving a zone does not jump it ahead of the quantity prices.
      const before = product.zonePrices?.[zoneId]
      if (price === before || (price === null && before === undefined)) return
      updates[`products/${productId}/zonePrices/${zoneId}`] = price === null ? null : Math.max(price, 0)
      updates[`products/${productId}/zonePricesUpdatedAt/${zoneId}`] = price === null ? null : now
    })
    if (!Object.keys(updates).length) return

    await update(ref(db, 'erp'), updates)
    await writeActivity('zone_prices_updated', 'inventory', `Updated product prices for zone ${data.zones[zoneId].name}.`)
  }

  async function saveCashPrices(prices: Record<string, number | null>) {
    requireAdminUser('change prices')
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const now = new Date().toISOString()
    const updates: Record<string, number | string | null> = {}
    let changed = 0
    Object.entries(prices).forEach(([productId, price]) => {
      const product = data.products[productId]
      if (!product) return
      if (price !== null && !(Number.isFinite(price) && price >= 0)) throw new Error(`The cash price of ${product.name} must be 0 or more.`)
      const before = typeof product.cashPrice === 'number' ? product.cashPrice : null
      if (price === before) return
      updates[`products/${productId}/cashPrice`] = price
      updates[`products/${productId}/updatedAt`] = now
      changed += 1
    })
    if (changed === 0) return

    await update(ref(getDatabaseOrThrow(), 'erp'), updates)
    await writeActivity('cash_prices_updated', 'inventory', `Changed the cash price of ${changed} product${changed === 1 ? '' : 's'}.`)
  }

  async function saveGeneralPrices(prices: Record<string, number>) {
    requireAdminUser('change prices')
    if (!data) {
      return
    }

    const now = new Date().toISOString()
    const updates: Record<string, number | string | PriceTier[]> = {}
    let changed = 0
    Object.entries(prices).forEach(([productId, price]) => {
      const product = data.products[productId]
      if (!product || !(price >= 0) || price === product.wholesalePrice) return
      updates[`products/${productId}/wholesalePrice`] = price
      updates[`products/${productId}/updatedAt`] = now
      // The minimum-1 quantity price is the general price: keep them the same.
      const tiers = priceTiersOf(product)
      if (tiers.length) {
        updates[`products/${productId}/priceTiers`] = tiers.map((tier) => (tier.minQty === 1 ? { minQty: 1, price } : tier))
        updates[`products/${productId}/priceTiersUpdatedAt`] = now
      }
      changed += 1
    })
    if (changed === 0) {
      return
    }

    await update(ref(getDatabaseOrThrow(), 'erp'), updates)
    await writeActivity('general_prices_updated', 'inventory', `Changed the price of ${changed} product${changed === 1 ? '' : 's'} for every dealer.`)
  }

  async function savePriceTiers(productId: string, tiers: PriceTier[] | null) {
    requireAdminUser('change prices')
    const product = data?.products[productId]
    if (!data || !product) {
      throw new Error('Product not found.')
    }

    const next = (tiers ?? []).map((tier) => ({ minQty: Number(tier.minQty), price: Number(tier.price) }))
    if (next.length) {
      const problem = validateTiers(next)
      if (problem) throw new Error(problem)
    }
    const keep = next.length > 1
    if (!keep && !priceTiersOf(product).length) {
      throw new Error('Add a second quantity price, for example 5 or more.')
    }

    const now = new Date().toISOString()
    const updates: Record<string, number | string | PriceTier[] | null> = {
      [`products/${productId}/priceTiers`]: keep ? next : null,
      [`products/${productId}/priceTiersUpdatedAt`]: keep ? now : null,
      [`products/${productId}/updatedAt`]: now,
    }
    // The minimum-1 quantity price is the general price.
    if (next.length) updates[`products/${productId}/wholesalePrice`] = next[0].price
    await update(ref(getDatabaseOrThrow(), 'erp'), updates)
    await writeActivity(
      'price_tiers_updated',
      'inventory',
      keep
        ? `Set the quantity prices of ${product.name}: ${next.map((tier) => `${tier.minQty}+ ${tier.price.toLocaleString()}`).join(', ')}.`
        : `Removed the quantity prices of ${product.name}.`
    )
  }

  async function saveDealerPrices(customerId: string, prices: Record<string, number | null>) {
    requireAdminUser('change prices')
    const customer = data?.customers[customerId]
    if (!data || !customer) {
      throw new Error('Dealer not found.')
    }

    const now = new Date().toISOString()
    const updates: Record<string, number | string | null> = {}
    Object.entries(prices).forEach(([productId, price]) => {
      if (!data.products[productId]) return
      // An unchanged price keeps its date, so re-saving a dealer does not jump it ahead of the quantity prices.
      const before = customer.prices?.[productId]
      if (price === before || (price === null && before === undefined)) return
      updates[`customers/${customerId}/prices/${productId}`] = price === null ? null : Math.max(price, 0)
      updates[`customers/${customerId}/pricesUpdatedAt/${productId}`] = price === null ? null : now
    })
    if (!Object.keys(updates).length) return

    await update(ref(getDatabaseOrThrow(), 'erp'), updates)
    await writeActivity('dealer_prices_updated', 'inventory', `Updated the dealer prices of ${customer.name}.`)
  }

  async function saveZonePriceExclusions(zoneId: string, customerIds: string[]) {
    requireAdminUser('change prices')
    const zone = data?.zones[zoneId]
    if (!data || !zone) {
      throw new Error('Zone not found.')
    }

    const valid = Array.from(new Set(customerIds.filter((id) => data.customers[id])))
    await update(ref(getDatabaseOrThrow(), `erp/zones/${zoneId}`), { priceExcludedCustomerIds: valid, updatedAt: new Date().toISOString() })
    await writeActivity(
      'zone_price_exclusions_updated',
      'inventory',
      valid.length
        ? `${valid.length} dealer${valid.length === 1 ? '' : 's'} of ${zone.name} now keep the general price.`
        : `Every dealer of ${zone.name} now follows its zone prices.`
    )
  }

  async function updateSettings(input: Partial<SettingsRecord>) {
    if (!currentUser || !userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can change these settings.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/settings'), input)
    await writeActivity('settings_updated', 'settings', `Updated settings: ${Object.keys(input).join(', ')}.`)
  }

  /** The status list as shown: the saved one, or the defaults until an admin first edits it. */
  function orderStatusMap() {
    return Object.fromEntries(getOrderStatuses(data?.settings).map((status) => [status.id, status]))
  }

  /** True while the database has no status list yet, so the first edit must also write the defaults. */
  function orderStatusesUnsaved() {
    return Object.keys(data?.settings.orderStatuses ?? {}).length === 0
  }

  async function saveOrderStatus(input: Pick<OrderStatusConfig, 'label' | 'color' | 'isFinal' | 'isDelivered' | 'isCancelled'>, statusId?: string) {
    requireAdminUser('change order statuses')
    const label = input.label.trim()
    if (!label) {
      throw new Error('Enter a status name.')
    }

    const statuses = orderStatusMap()
    if (Object.values(statuses).some((status) => status.id !== statusId && status.label.toLowerCase() === label.toLowerCase())) {
      throw new Error(`A status called "${label}" already exists.`)
    }
    if (statusId && !statuses[statusId]) {
      throw new Error('That status no longer exists.')
    }

    const id = statusId ?? createId('status')
    const order = statusId ? statuses[statusId].order : Math.max(-1, ...Object.values(statuses).map((status) => status.order)) + 1
    const previous = statusId ? statuses[statusId] : null
    const isCancelled = Boolean(input.isCancelled)
    if (isCancelled && input.isDelivered) {
      throw new Error('A status cannot both cancel the order and count as delivered.')
    }
    if (previous && Boolean(previous.isCancelled) !== isCancelled) {
      // Orders already on it hold (or gave back) their stock and dealer due by the old setting.
      const holding = toArray(data?.orders).filter(
        (entry) => entry.status === previous.id || (entry.items ?? []).some((item) => item.status === previous.id)
      )
      if (holding.length) {
        throw new Error(`Move the ${holding.length} order${holding.length === 1 ? '' : 's'} off "${previous.label}" before changing whether it cancels the order.`)
      }
    }
    statuses[id] = { id, label, color: input.color, order, isFinal: input.isFinal, isDelivered: input.isDelivered, isCancelled }

    // Only this status's path is written, so the rest of the saved list is left as it is.
    await update(ref(getDatabaseOrThrow(), 'erp/settings/orderStatuses'), orderStatusesUnsaved() ? statuses : { [id]: statuses[id] })
    await writeActivity(
      'order_status_saved',
      'settings',
      previous ? `Updated order status "${previous.label}"${previous.label === label ? '' : ` to "${label}"`}.` : `Added order status "${label}".`
    )
    return id
  }

  async function reorderOrderStatuses(statusIds: string[]) {
    requireAdminUser('change order statuses')
    const statuses = orderStatusMap()
    const ordered = [...statusIds.filter((id) => statuses[id]), ...Object.keys(statuses).filter((id) => !statusIds.includes(id))]
    const unsaved = orderStatusesUnsaved()
    const changes: Record<string, unknown> = {}
    ordered.forEach((id, index) => {
      statuses[id] = { ...statuses[id], order: index }
      if (unsaved) changes[id] = statuses[id]
      else changes[`${id}/order`] = index
    })

    await update(ref(getDatabaseOrThrow(), 'erp/settings/orderStatuses'), changes)
    await writeActivity('order_statuses_reordered', 'settings', `Reordered order statuses: ${ordered.map((id) => statuses[id].label).join(' → ')}.`)
  }

  async function deleteOrderStatus(statusId: string, replacementId: string) {
    requireAdminUser('change order statuses')
    if (!data) {
      return
    }
    if (PROTECTED_ORDER_STATUS_IDS.includes(statusId)) {
      throw new Error('This status is set by the order and delivery workflow. Rename it instead of deleting it.')
    }

    const statuses = orderStatusMap()
    const removed = statuses[statusId]
    if (!removed) {
      return
    }

    const affected = toArray(data.orders).filter((order) => order.status === statusId || (order.items ?? []).some((item) => item.status === statusId))
    if (affected.length && (!statuses[replacementId] || replacementId === statusId)) {
      throw new Error('Pick another status for the orders that use this one.')
    }
    // Cancelling an order, or bringing one back, goes through approval, so a deleted status cannot do it.
    if (affected.length && Boolean(removed.isCancelled) !== Boolean(statuses[replacementId]?.isCancelled)) {
      throw new Error(
        removed.isCancelled
          ? `Pick a status that also cancels the order: bringing a cancelled order back needs approval.`
          : `Pick a status that does not cancel the order: cancelling an order needs approval.`
      )
    }
    // Cancelling is for whole orders only, so a product cannot be moved alone onto a cancelling status.
    const partly = affected.filter((order) => orderLineStates(data.settings, order).some((line) => line.status !== statusId))
    if (partly.length && statuses[replacementId]?.isCancelled) {
      throw new Error(`${partly.length} order${partly.length === 1 ? ' has' : 's have'} only some products on "${removed.label}". Pick a status that does not cancel the order.`)
    }

    // One multi-path write, so the orders and the list never disagree.
    const changes: Record<string, unknown> = { [`settings/orderStatuses/${statusId}`]: null }
    if (orderStatusesUnsaved()) {
      for (const [id, status] of Object.entries(statuses)) {
        if (id !== statusId) changes[`settings/orderStatuses/${id}`] = status
      }
    }
    const now = new Date().toISOString()
    const stockMoves: StockMove[] = []
    for (const order of affected) {
      const next = orderLineUpdates(order, (current) => (current === statusId ? replacementId : current), now)
      Object.assign(changes, next.updates)
      const stock = orderStatusStockMoves(order, next.status, now)
      stockMoves.push(...stock.moves)
      if (stock.state) changes[`orders/${order.id}/stockState`] = stock.state
    }
    Object.assign(changes, planStockMoves(data.products, stockMoves, { now, warehouses: data.warehouses, by: stockBy() }).updates)

    await update(ref(getDatabaseOrThrow(), 'erp'), changes)
    await writeActivity(
      'order_status_deleted',
      'settings',
      affected.length
        ? `Deleted order status "${removed.label}" and moved ${affected.length} order${affected.length === 1 ? '' : 's'} to "${statuses[replacementId].label}".`
        : `Deleted order status "${removed.label}".`
    )
  }

  /**
   * What an order's stock does when it moves to `nextStatus`. Only orders approved since stock was
   * kept per warehouse (`stockState` set) move stock:
   * - not yet posted, into a cancelling status: its held stock is given back;
   * - given back, out of a cancelling status: it is held again (refused if it is no longer there);
   * - not yet posted, into a status that counts as delivered: refused, since posting the delivery
   *   is what takes the stock from a warehouse;
   * - posted for delivery: the goods have left, so no status change moves stock.
   */
  function orderStatusStockMoves(order: OrderRecord, nextStatus: string, now: string): { moves: StockMove[]; state?: OrderStockState } {
    const next = getOrderStatus(data?.settings, nextStatus)
    // Posted already (even if its stock was not taken by this code, as after a rollback): the goods have left.
    if (order.delivery) return { moves: [] }
    if (order.stockState === 'reserved') {
      if (next.isCancelled) return { moves: orderStockMoves(order, 'release', now), state: 'released' }
      if (next.isDelivered) {
        throw new Error(`Post ${order.billNumber} for delivery first, so its stock leaves the right warehouse.`)
      }
    }
    if (order.stockState === 'released' && !next.isCancelled) {
      if (next.isDelivered) {
        throw new Error(`Post ${order.billNumber} for delivery first, so its stock leaves the right warehouse.`)
      }
      return { moves: orderStockMoves(order, 'reserve', now), state: 'reserved' }
    }
    return { moves: [] }
  }

  /** `orderStatusStockMoves` as database writes, ready to go with the status change. */
  function orderStatusStock(order: OrderRecord, nextStatus: string, now: string) {
    const { moves, state } = orderStatusStockMoves(order, nextStatus, now)
    if (!data || !state) return { updates: {} }
    return {
      updates: {
        ...planStockMoves(data.products, moves, { now, warehouses: data.warehouses, by: stockBy() }).updates,
        [`orders/${order.id}/stockState`]: state,
      },
    }
  }

  /**
   * Writes that move the order's products to `lineStatus(current)`: each product's status and
   * delivered date (kept when it was delivered already, stamped `now` on arriving, cleared
   * otherwise), and the order's status and delivered date worked out from them.
   * Keys are relative to `erp/`, or to the order itself with `prefix` ''.
   */
  function orderLineUpdates(order: OrderRecord, lineStatus: (current: string, index: number) => string, now: string, prefix = `orders/${order.id}/`) {
    const settings = data?.settings
    const lines = orderLineStates(settings, order).map((line, index) => {
      const status = lineStatus(line.status, index)
      return { status, deliveredAt: nextDeliveredAt(settings, { status: line.status, deliveredAt: line.deliveredAt ?? undefined }, status, now) }
    })
    const orderStatus = lineStatus(order.status, -1)
    const derived = lines.length ? deriveOrderStatus(settings, lines) : { status: orderStatus, deliveredAt: nextDeliveredAt(settings, order, orderStatus, now) }
    const updates: Record<string, unknown> = { [`${prefix}status`]: derived.status, [`${prefix}deliveredAt`]: derived.deliveredAt }
    lines.forEach((line, index) => {
      updates[`${prefix}items/${index}/status`] = line.status
      updates[`${prefix}items/${index}/deliveredAt`] = line.deliveredAt
    })
    return { updates, status: derived.status }
  }

  async function updateOrderStatus(orderId: string, status: OrderRecord['status']): Promise<'changed' | 'requested'> {
    if (!data) {
      return 'changed'
    }
    if (!hasPermissionCheck(data, currentUser, 'sales.edit')) {
      throw new Error('You do not have permission to change order status.')
    }
    if (!getOrderStatuses(data.settings).some((entry) => entry.id === status)) {
      throw new Error('That status no longer exists.')
    }

    const db = getDatabaseOrThrow()
    const order = data.orders[orderId]
    if (!order) {
      return 'changed'
    }

    const label = getOrderStatus(data.settings, status).label
    const previousLabel = getOrderStatus(data.settings, order.status).label
    const billNumber = order.billNumber || orderId
    // The order may already show this status while some of its products are on another.
    if (order.status === status && orderLineStates(data.settings, order).every((line) => line.status === status)) {
      return 'changed'
    }
    // Cancelling an order, or bringing a cancelled one back, changes the dealer's due: both approvals.
    if (Boolean(getOrderStatus(data.settings, status).isCancelled) !== isOrderCancelled(data.settings, order)) {
      await submitOrderCancellation(order, status)
      return 'requested'
    }
    const now = new Date().toISOString()
    const stock = orderStatusStock(order, status, now)
    await update(ref(db, 'erp'), {
      ...orderLineUpdates(order, () => status, now).updates,
      ...stock.updates,
    })
    await writeActivity('order_status_changed', 'sales', `Moved order ${billNumber} from ${previousLabel} to ${label}.`)
    // Status changes need no approval, but each one is on the Daily Audit for the Chairman to see.
    await writeAuditEntry({
      kind: 'order_status',
      refId: orderId,
      decision: 'changed',
      party: order.customerName,
      summary: `${billNumber}: ${previousLabel} → ${label}`,
      amount: order.total,
      submittedByName: currentUser?.name ?? '',
      submittedByRole: currentUser ? roleNameOf(currentUser.id) : '',
      submittedAt: new Date().toISOString(),
    })
    await writeNotification(
      'Order status updated',
      `Order ${billNumber} status was updated to "${label}" by ${currentUser?.name ?? 'Admin'}.`,
      'info',
      ['admin', 'sales_person', 'accountant']
    )
    return 'changed'
  }

  function pendingCancellationOf(orderId: string) {
    return toArray(data?.orderCancellationRequests).find((request) => request.orderId === orderId && request.status === 'pending') ?? null
  }

  /** Sends the cancellation (or reinstatement) of an approved order to the Authorizer. */
  async function submitOrderCancellation(order: OrderRecord, toStatus: string) {
    if (!data || !currentUser) {
      return
    }
    const action = isOrderCancelled(data.settings, order) ? 'reinstate' : 'cancel'
    const billNumber = order.billNumber || order.id
    if (action === 'cancel' && order.delivery) {
      throw new Error(`${billNumber} has been posted for delivery, so its goods have left. It cannot be cancelled.`)
    }
    if (pendingCancellationOf(order.id)) {
      throw new Error(`A ${action === 'cancel' ? 'cancellation' : 'change'} of ${billNumber} is already waiting for approval.`)
    }
    const customer = data.customers[order.customerId]

    const id = createId('order_cancellation')
    const now = new Date().toISOString()
    const request: OrderCancellationRequestRecord = {
      id,
      action,
      orderId: order.id,
      billNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      fromStatus: order.status,
      toStatus,
      amount: order.total,
      paid: order.paid,
      status: 'pending',
      zoneId: customer ? customerZoneId(customer, toArray(data.zones)) : order.zoneId ?? '',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/orderCancellationRequests'), { [id]: request })

    const what = action === 'cancel' ? `the cancellation of ${billNumber}` : `bringing back ${billNumber}`
    await writeActivity('order_cancellation_submitted', 'sales', `Submitted ${what} (${order.customerName}) for approval.`)
    await writeNotification(
      action === 'cancel' ? 'Order cancellation awaiting the Authorizer' : 'Order reinstatement awaiting the Authorizer',
      `${currentUser.name} asked for ${what} for ${order.customerName} (${order.total.toLocaleString()}).`,
      'warning',
      stageRoles('authorizer')
    )
  }

  /**
   * The writes a final approval makes, all in one update: the order (and each product) on the new
   * status, its stock given back (or held again), and the ledger line taking the bill off the sheet
   * (or putting it back), unless the sheet already shows it that way.
   */
  function orderCancellationWrites(request: OrderCancellationRequestRecord, now: string) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }
    const order = data.orders[request.orderId]
    if (!order) {
      throw new Error(`${request.billNumber} no longer exists. Reject the request instead.`)
    }
    const cancelling = request.action === 'cancel'
    const target = getOrderStatuses(data.settings).find((status) => status.id === request.toStatus)
    if (!target || Boolean(target.isCancelled) !== cancelling) {
      throw new Error(`The status asked for no longer ${cancelling ? 'cancels' : 'reopens'} the order. Reject the request and ask again.`)
    }
    if (isOrderCancelled(data.settings, order) === cancelling) {
      throw new Error(`${request.billNumber} is already ${cancelling ? 'cancelled' : 'open'}. Reject the request instead.`)
    }
    if (cancelling && order.delivery) {
      throw new Error(`${request.billNumber} has been posted for delivery since, so it cannot be cancelled. Reject the request instead.`)
    }
    const customer = data.customers[order.customerId]
    if (!customer) {
      throw new Error('This dealer no longer exists. Reject the request instead.')
    }

    const updates: Record<string, unknown> = {
      ...orderLineUpdates(order, () => target.id, now).updates,
      ...orderStatusStock(order, target.id, now).updates,
    }
    // An order cancelled before this existed has no ledger line yet; bringing it back then adds none either.
    const reversed = reversedOrderIds(toArray(data.creditLedgerEntries)).has(order.id)
    let entryId = ''
    if (cancelling !== reversed) {
      entryId = createId('credit_entry')
      const entry: CreditLedgerEntryRecord = {
        id: entryId,
        customerId: customer.id,
        customerName: customer.name,
        date: now,
        particulars: `${cancelling ? 'Cancelled' : 'Reinstated'} ${request.billNumber}`,
        qty: 0,
        unitPrice: 0,
        debit: cancelling ? order.total : 0,
        credit: cancelling ? 0 : order.total,
        kind: cancelling ? 'order_cancelled' : 'order_reinstated',
        orderId: order.id,
        billNumber: order.billNumber ?? '',
        createdAt: now,
      }
      updates[`creditLedgerEntries/${entryId}`] = entry
      updates[`orderCancellationRequests/${request.id}/entryId`] = entryId
      Object.assign(updates, ledgerChanged(customer.id))
    }
    return { updates, entryId, order }
  }

  async function reviewOrderCancellation(requestId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }
    const request = data.orderCancellationRequests[requestId]
    if (!request) {
      throw new Error('Order cancellation not found.')
    }

    const cancelling = request.action === 'cancel'
    let entryId = ''
    const outcome = await reviewAtStage({
      section: 'orderCancellationRequests',
      id: requestId,
      record: request,
      noun: 'order cancellation',
      what: `${cancelling ? 'the cancellation of' : 'bringing back'} ${request.billNumber} for ${request.customerName}`,
      decision,
      customerId: request.customerId,
      post: async (approval) => {
        const writes = orderCancellationWrites(request, new Date().toISOString())
        entryId = writes.entryId
        await update(ref(getDatabaseOrThrow(), 'erp'), { ...approval, ...writes.updates })
        if (entryId) await syncCustomerDue(request.customerId)
      },
    })
    if (outcome === 'authorized') return

    const toLabel = getOrderStatus(data.settings, request.toStatus).label
    await writeAuditEntry({
      kind: 'order_cancellation',
      refId: requestId,
      decision: outcome,
      party: request.customerName,
      summary: [
        `${request.billNumber}: ${cancelling ? 'cancel' : 'bring back'} (${getOrderStatus(data.settings, request.fromStatus).label} → ${toLabel})`,
        outcome === 'approved' && entryId ? `${cancelling ? 'Debit' : 'Credit'} ${request.amount.toLocaleString()} on the ledger` : '',
        request.authorizedByName && `Authorized by ${request.authorizedByName}`,
      ]
        .filter(Boolean)
        .join(' · '),
      amount: request.amount,
      submittedByName: request.submittedByName,
      submittedByRole: roleNameOf(request.submittedById),
      submittedAt: request.createdAt,
    })
    if (outcome === 'approved') {
      await writeNotification(
        cancelling ? 'Order cancelled' : 'Order brought back',
        `${request.billNumber} (${request.customerName}) is now "${toLabel}"${entryId ? `; ${request.amount.toLocaleString()} ${cancelling ? 'taken off' : 'put back on'} the dealer's credit` : ''}.`,
        'info',
        ['admin', 'sales_person', 'accountant']
      )
    }
  }

  async function updateOrderItemStatus(orderId: string, itemIndex: number, status: OrderRecord['status']) {
    if (!data) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'sales.edit')) {
      throw new Error('You do not have permission to change order status.')
    }
    const next = getOrderStatuses(data.settings).find((entry) => entry.id === status)
    if (!next) {
      throw new Error('That status no longer exists.')
    }
    const order = data.orders[orderId]
    const item = order?.items?.[itemIndex]
    if (!order || !item) {
      return
    }
    const billNumber = order.billNumber || orderId
    if (next.isCancelled) {
      throw new Error(`Products cannot be cancelled one at a time. Change the status of the whole order ${billNumber} instead.`)
    }
    if (getOrderStatus(data.settings, order.status).isCancelled || order.stockState === 'released') {
      throw new Error(`${billNumber} is cancelled. Move the whole order back to an open status first.`)
    }
    // Same rule as for the whole order: posting the delivery is what takes the stock from a warehouse.
    if (next.isDelivered && !order.delivery && order.stockState === 'reserved') {
      throw new Error(`Post ${billNumber} for delivery first, so its stock leaves the right warehouse.`)
    }
    const previous = orderLineStates(data.settings, order)[itemIndex].status
    if (previous === status) {
      return
    }

    const now = new Date().toISOString()
    const result = orderLineUpdates(order, (current, index) => (index === itemIndex ? status : current), now)
    await update(ref(getDatabaseOrThrow(), 'erp'), result.updates)

    const label = next.label
    const previousLabel = getOrderStatus(data.settings, previous).label
    const orderLabel = getOrderStatus(data.settings, result.status).label
    await writeActivity('order_status_changed', 'sales', `Moved ${item.productName} on order ${billNumber} from ${previousLabel} to ${label}.`)
    // Logged like a whole-order status change, on the Daily Audit.
    await writeAuditEntry({
      kind: 'order_status',
      refId: orderId,
      decision: 'changed',
      party: order.customerName,
      summary: `${billNumber} · ${item.productName}: ${previousLabel} → ${label}${result.status === order.status ? '' : ` (order now ${orderLabel})`}`,
      amount: item.quantity * item.unitPrice,
      submittedByName: currentUser?.name ?? '',
      submittedByRole: currentUser ? roleNameOf(currentUser.id) : '',
      submittedAt: now,
    })
    await writeNotification(
      'Order status updated',
      `${item.productName} on order ${billNumber} was updated to "${label}" by ${currentUser?.name ?? 'Admin'}.`,
      'info',
      ['admin', 'sales_person', 'accountant']
    )
  }

  async function createTask(input: TaskInput) {
    if (!data || !currentUser) {
      return
    }

    const db = getDatabaseOrThrow()
    const assignee = data.users[input.assigneeId]
    if (!assignee) {
      throw new Error('Assignee not found.')
    }

    const taskId = createId('task')
    const now = new Date().toISOString()

    await update(ref(db, 'erp/tasks'), {
      [taskId]: {
        id: taskId,
        title: input.title,
        description: input.description,
        module: input.module,
        status: 'pending',
        priority: input.priority,
        assigneeId: assignee.id,
        assigneeName: assignee.name,
        dueDate: input.dueDate,
        createdBy: currentUser.id,
        createdAt: now,
      },
    })

    await writeActivity('task_created', 'operations', `Assigned "${input.title}" to ${assignee.name}.`)
    await writeNotification(
      'New task assigned',
      `Task "${input.title}" was assigned to ${assignee.name} by ${currentUser?.name ?? 'Admin'}.`,
      'info',
      ['admin', assignee.roleId]
    )
  }

  async function createUser(input: UserInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before creating users.')
    }

    // The API route re-checks this server-side; this is only for a fast, clear error.
    if (!hasPermissionCheck(data, currentUser, 'users.create')) {
      throw new Error('You do not have permission to create users.')
    }

    const created = await callUserApi('POST', {
      name: input.name,
      loginId: input.loginId,
      email: input.email,
      phone: input.phone,
      password: input.password,
      roleId: input.roleId,
      title: input.title,
      zoneIds: input.zoneIds ?? [],
      areaKeys: input.areaKeys ?? [],
      reportsTo: input.reportsTo ?? '',
      extraRoleIds: input.extraRoleIds ?? [],
    })

    await writeActivity(
      'user_created',
      'admin',
      `Created user ${input.name.trim()} with ${data.roles[input.roleId]?.name ?? input.roleId} access.`
    )
    await writeNotification(
      'New user registered',
      `User ${input.name.trim()} was registered as ${data.roles[input.roleId]?.name ?? input.roleId} by ${currentUser.name}.`,
      'info',
      ['admin']
    )
    await notifyRoleRequests(created?.user, [])
  }

  async function updateUser(userId: string, input: UserInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before updating users.')
    }

    if (!hasPermissionCheck(data, currentUser, 'users.edit')) {
      throw new Error('You do not have permission to update users.')
    }

    const previousRequests = data.users[userId]?.pendingRoleIds ?? []
    const updated = await callUserApi('PATCH', {
      userId,
      name: input.name,
      loginId: input.loginId,
      email: input.email,
      phone: input.phone,
      password: input.password,
      roleId: input.roleId,
      title: input.title,
      zoneIds: input.zoneIds ?? [],
      areaKeys: input.areaKeys ?? [],
      reportsTo: input.reportsTo ?? '',
      extraRoleIds: input.extraRoleIds ?? [],
    })

    await writeActivity('user_updated', 'admin', `Updated user ${input.name.trim()}.`)
    await notifyRoleRequests(updated?.user, previousRequests)
  }

  /** Lets the admins know a user was put forward for roles that wait for their approval. */
  async function notifyRoleRequests(user: UserRecord | undefined, previousRequests: string[]) {
    const requested = (user?.pendingRoleIds ?? []).filter((roleId) => !previousRequests.includes(roleId))
    if (!user || !requested.length || !data) return

    const names = requested.map((roleId) => data.roles[roleId]?.name ?? roleId).join(', ')
    await writeActivity('role_requested', 'admin', `Requested ${names} for ${user.name}.`)
    await writeNotification(
      'Role approval needed',
      `${currentUser?.name ?? 'Someone'} asked to give ${user.name} the ${names} role. Approve or reject it under User & Role Management.`,
      'warning',
      ['admin']
    )
  }

  async function reviewRoleRequest(userId: string, roleId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      throw new Error('You need to log in before reviewing role requests.')
    }

    // The API route re-checks this server-side.
    if (currentUser.roleId !== 'admin') {
      throw new Error('Only an admin can approve or reject role requests.')
    }

    const user = data.users[userId]
    await callUserApi('PUT', { userId, roleId, decision })
    await writeActivity(
      decision === 'approve' ? 'role_request_approved' : 'role_request_rejected',
      'admin',
      `${decision === 'approve' ? 'Approved' : 'Rejected'} the ${data.roles[roleId]?.name ?? roleId} role for ${user?.name ?? userId}.`
    )
  }

  async function deleteUser(userId: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before deleting users.')
    }

    if (!hasPermissionCheck(data, currentUser, 'users.delete')) {
      throw new Error('You do not have permission to delete users.')
    }

    if (userId === currentUser.id) {
      throw new Error('You cannot delete your own account.')
    }

    const existing = data.users[userId]
    if (!existing) {
      throw new Error('User not found.')
    }

    await callUserApi('DELETE', { userId })
    await writeActivity('user_deleted', 'admin', `Deleted user ${existing.name}.`)
  }


  async function createRole(input: RoleInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before creating roles.')
    }

    if (!hasPermissionCheck(data, currentUser, 'roles.create')) {
      throw new Error('You do not have permission to create roles.')
    }

    const name = input.name.trim()
    if (!name) {
      throw new Error('Role name is required.')
    }

    const nameExists = Object.values(data.roles).some(
      (role) => role.name.trim().toLowerCase() === name.toLowerCase()
    )
    if (nameExists) {
      throw new Error('A role with that name already exists.')
    }

    const validPermissionIds = new Set(Object.keys(data.permissions))
    const permissions = input.permissions.filter((permission) => validPermissionIds.has(permission))
    const zoneIds = Array.from(new Set((input.zoneIds ?? []).filter((zoneId) => data.zones[zoneId])))

    const db = getDatabaseOrThrow()
    const id = createId('role')
    const role: RoleRecord = {
      id,
      name,
      description: input.description?.trim() ?? '',
      permissions,
      zoneIds,
      dataScope: input.dataScope === 'assigned' ? 'assigned' : 'all',
      requiresApproval: Boolean(input.requiresApproval),
    }

    await update(ref(db, 'erp/roles'), { [id]: role })
    await writeActivity('role_created', 'admin', `Created role ${role.name} with ${permissions.length} permission(s).`)
  }

  async function updateRole(roleId: string, input: RoleInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before updating roles.')
    }

    if (!hasPermissionCheck(data, currentUser, 'roles.edit')) {
      throw new Error('You do not have permission to update roles.')
    }

    const existing = data.roles[roleId]
    if (!existing) {
      throw new Error('Role not found.')
    }

    const name = input.name.trim()
    if (!name) {
      throw new Error('Role name is required.')
    }

    const nameExists = Object.values(data.roles).some(
      (role) => role.id !== roleId && role.name.trim().toLowerCase() === name.toLowerCase()
    )
    if (nameExists) {
      throw new Error('A role with that name already exists.')
    }

    const validPermissionIds = new Set(Object.keys(data.permissions))
    const permissions = input.permissions.filter((permission) => validPermissionIds.has(permission))
    // The admin role always sees every zone.
    const zoneIds = roleId === 'admin' ? [] : Array.from(new Set((input.zoneIds ?? []).filter((zoneId) => data.zones[zoneId])))

    const db = getDatabaseOrThrow()
    const updatedRole: RoleRecord = {
      ...existing,
      name,
      description: input.description?.trim() ?? '',
      permissions,
      zoneIds,
      // The admin role always sees everything.
      dataScope: roleId !== 'admin' && input.dataScope === 'assigned' ? 'assigned' : 'all',
      requiresApproval: roleId !== 'admin' && Boolean(input.requiresApproval),
    }

    await update(ref(db, `erp/roles/${roleId}`), updatedRole)
    await writeActivity('role_updated', 'admin', `Updated role ${updatedRole.name}.`)
  }

  async function deleteRole(roleId: string, reassignRoleId?: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before deleting roles.')
    }

    if (!hasPermissionCheck(data, currentUser, 'roles.delete')) {
      throw new Error('You do not have permission to delete roles.')
    }

    if (roleId === 'admin') {
      throw new Error('The Admin role cannot be deleted.')
    }

    const existing = data.roles[roleId]
    if (!existing) {
      throw new Error('Role not found.')
    }

    const assignedUsers = Object.values(data.users).filter((user) => user.roleId === roleId)
    if (assignedUsers.length > 0) {
      if (!reassignRoleId || reassignRoleId === roleId || !data.roles[reassignRoleId]) {
        throw new Error(
          `Choose a role to move the ${assignedUsers.length} user(s) currently assigned to ${existing.name} to.`
        )
      }
    }

    const db = getDatabaseOrThrow()
    const updates: Record<string, unknown> = { [`roles/${roleId}`]: null }
    for (const user of assignedUsers) {
      updates[`users/${user.id}/roleId`] = reassignRoleId
    }

    await update(ref(db, 'erp'), updates)
    await writeActivity(
      'role_deleted',
      'admin',
      assignedUsers.length > 0
        ? `Deleted role ${existing.name} and moved ${assignedUsers.length} user(s) to ${data.roles[reassignRoleId!]?.name}.`
        : `Deleted role ${existing.name}.`
    )
  }

  async function updateTaskStatus(taskId: string, status: TaskRecord['status']) {
    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/tasks/${taskId}`), { status })
    await writeActivity('task_updated', 'operations', `Updated task ${taskId} to ${status}.`)
  }

  async function markNotificationRead(notificationId: string) {
    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/notifications/${notificationId}`), { read: true })
  }

  async function markAllNotificationsRead(notificationIds: string[]) {
    if (notificationIds.length === 0) {
      return
    }
    const db = getDatabaseOrThrow()
    const updates: Record<string, boolean> = {}
    for (const id of notificationIds) {
      updates[`erp/notifications/${id}/read`] = true
    }
    await update(ref(db), updates)
  }

  /** Adding or editing an expense on the finance page waits for both approvals; `approved` applies it. */
  async function saveExpense(input: ExpenseInput, expenseId?: string, options: ApplyOptions & { submitter?: { id: string; name: string } } = {}) {
    if (!data || !currentUser) {
      return
    }

    const category = input.category.trim()
    if (!category) {
      throw new Error('Expense category is required.')
    }

    if (input.amount <= 0) {
      throw new Error('Expense amount must be greater than zero.')
    }

    const existingExpense = expenseId ? data.expenses[expenseId] : null
    if (!options.approved) {
      await requestChange('expense', existingExpense ? 'update' : 'create', existingExpense?.id ?? '', category, input)
      return
    }

    const db = getDatabaseOrThrow()
    const id = existingExpense?.id ?? createId('expense')
    const now = new Date().toISOString()
    const expense = {
      id,
      category,
      amount: input.amount,
      note: input.note?.trim() ?? '',
      date: input.date?.trim() || now,
      createdBy: existingExpense?.createdBy ?? options.submitter?.id ?? currentUser.id,
      createdByName: existingExpense?.createdByName ?? options.submitter?.name ?? currentUser.name,
      createdAt: existingExpense?.createdAt ?? now,
    }

    await update(ref(db, 'erp'), { ...options.alsoWrite, [`expenses/${id}`]: expense })
    await writeActivity(
      existingExpense ? 'expense_updated' : 'expense_created',
      'finance',
      existingExpense ? `Updated ${category} expense entry.` : `Recorded ${category} expense of ${expense.amount}.`
    )
  }

  async function saveInvestor(input: InvestorInput, investorId?: string) {
    if (!data) return
    const name = input.name.trim()
    const mobile = input.mobile.trim()
    if (!name) throw new Error('Investor name is required.')
    if (!mobile) throw new Error('Investor mobile number is required.')
    if (input.amount <= 0) throw new Error('Investment amount must be greater than zero.')

    const existing = investorId ? data.investors[investorId] : null
    const id = existing?.id ?? createId('investor')
    const now = new Date().toISOString()
    const investor = {
      id,
      name,
      location: input.location?.trim() ?? '',
      mobile,
      products: input.products?.trim() ?? '',
      amount: input.amount,
      note: input.note?.trim() ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/investors'), { [id]: investor })
    await writeActivity(existing ? 'investor_updated' : 'investor_created', 'finance', `${existing ? 'Updated' : 'Added'} investor ${name}.`)
  }

  async function submitExpense(input: ExpenseInput) {
    if (!data || !currentUser) {
      return
    }

    const category = input.category.trim()
    if (!category) {
      throw new Error('Select an expense category.')
    }
    if (EMPLOYEE_EXPENSE_CATEGORIES.includes(category) && !input.expenseBy?.trim()) {
      throw new Error(`Select the employee this ${category} is for.`)
    }

    const isTa = category === TA_CATEGORY
    const taType = isTa ? (input.taType ?? 'fixed') : undefined
    const taEntries =
      taType === 'actual'
        ? (input.taEntries ?? []).map((entry) => ({
            date: entry.date,
            from: entry.from.trim(),
            to: entry.to.trim(),
            reason: entry.reason.trim(),
            person: entry.person.trim(),
            vehicle: entry.vehicle.trim(),
            amount: entry.amount,
          }))
        : []
    if (taType === 'actual') {
      if (!taEntries.length) {
        throw new Error('Add at least one day to the actual TA form.')
      }
      if (taEntries.some((entry) => !entry.date || !entry.from || !entry.to || !entry.reason || !entry.vehicle || !(entry.amount > 0))) {
        throw new Error('Every TA trip needs from, to, reason, vehicle and an amount.')
      }
    }
    const amount = taType === 'actual' ? taEntries.reduce((sum, entry) => sum + entry.amount, 0) : input.amount

    if (!(amount > 0)) {
      throw new Error('Amount must be greater than zero.')
    }
    if (!input.documentUrl) {
      throw new Error('Attach a picture of the voucher.')
    }
    const expenseBy = input.expenseBy?.trim() || currentUser.name

    const db = getDatabaseOrThrow()
    const id = createId('expense')
    const now = new Date().toISOString()

    await update(ref(db, 'erp/expenses'), {
      [id]: {
        id,
        category,
        amount,
        note: input.note?.trim() ?? '',
        date: input.date?.trim() || now,
        expenseBy,
        documentUrl: input.documentUrl ?? '',
        documentPublicId: input.documentPublicId ?? '',
        ...(taType ? { taType, taEntries } : {}),
        ...(input.employeeId ? { employeeId: input.employeeId } : {}),
        ...(input.daMonth ? { daMonth: input.daMonth } : {}),
        status: 'pending',
        createdBy: currentUser.id,
        createdByName: currentUser.name,
        createdAt: now,
      },
    })

    const label = taType ? `${category} (${taType})` : category
    await writeActivity('expense_submitted', 'finance', `Submitted a ${amount.toLocaleString()} ${label} expense for approval.`)
    await writeNotification(
      'Expense awaiting the Authorizer',
      `${currentUser.name} submitted a ${amount.toLocaleString()} ${label} expense (by ${expenseBy}).`,
      'info',
      [...stageRoles('authorizer'), 'accountant']
    )
  }

  async function reviewExpense(expenseId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }

    const expense = data.expenses[expenseId]
    if (!expense) {
      throw new Error('Expense not found.')
    }

    const outcome = await reviewAtStage({
      section: 'expenses',
      id: expenseId,
      record: expense,
      noun: 'expense',
      what: `the ${expense.amount.toLocaleString()} ${expense.category} expense`,
      decision,
    })
    if (outcome === 'authorized') return

    await writeAuditEntry({
      kind: 'expense',
      refId: expenseId,
      decision: outcome,
      party: expense.expenseBy || expense.createdByName,
      summary: [expense.category, expense.note, expense.authorizedByName && `Authorized by ${expense.authorizedByName}`].filter(Boolean).join(' · '),
      amount: expense.amount,
      submittedByName: expense.createdByName,
      submittedByRole: roleNameOf(expense.createdBy),
      submittedAt: expense.createdAt,
      edits: expense.edits,
    })
  }

  async function markAttendance(day: string, marks: Record<string, AttendanceStatus | null>) {
    if (!data || !currentUser) {
      return
    }
    if (!canTakeAttendance) {
      throw new Error('You do not have access to take attendance. Ask an admin.')
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new Error('Pick a valid date.')
    }
    if (day > dayKey()) {
      throw new Error('Attendance cannot be taken for a future date.')
    }

    // Handlers limited to a zone only mark the employees they can see.
    const visibleEmployees = scopeDataToUserZones(data, currentUser).employees
    const now = new Date().toISOString()
    const updates: Record<string, unknown> = {}
    for (const [employeeId, status] of Object.entries(marks)) {
      if (!visibleEmployees[employeeId]) continue
      updates[`${day}/${employeeId}`] =
        status === null ? null : { status, markedById: currentUser.id, markedByName: currentUser.name, markedAt: now }
    }
    if (!Object.keys(updates).length) {
      return
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/attendance'), updates)
    await writeActivity('attendance_marked', 'employees', `Took attendance for ${Object.keys(updates).length} employee(s) on ${day}.`)
  }

  async function deleteExpense(expenseId: string, options: ApplyOptions = {}) {
    if (!data) {
      return
    }

    const expense = data.expenses[expenseId]
    if (!expense) {
      throw new Error('Expense not found.')
    }

    if (!options.approved) {
      await requestChange('expense', 'delete', expenseId, expense.category)
      return
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { ...options.alsoWrite, [`expenses/${expenseId}`]: null })
    await writeActivity('expense_deleted', 'finance', `Deleted ${expense.category} expense entry.`)
  }

  async function saveSeller(input: SellerInput, sellerId?: string) {
    if (!data) {
      return
    }

    const name = input.name.trim()
    if (!name) {
      throw new Error('Seller name is required.')
    }

    const phone = input.phone.trim()
    if (!phone) {
      throw new Error('Seller phone number is required.')
    }

    const db = getDatabaseOrThrow()
    const existingSeller = sellerId ? data.sellers[sellerId] : null
    const id = existingSeller?.id ?? createId('seller')
    const now = new Date().toISOString()
    const seller = {
      id,
      name,
      phone,
      location: input.location?.trim() ?? '',
      notes: input.notes?.trim() ?? '',
      createdAt: existingSeller?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(db, 'erp/sellers'), { [id]: seller })
    await writeActivity(
      existingSeller ? 'seller_updated' : 'seller_created',
      'sellers',
      existingSeller ? `Updated ${seller.name} seller details.` : `Added seller ${seller.name}.`
    )
  }

  async function deleteSeller(sellerId: string) {
    if (!data) {
      return
    }

    const seller = data.sellers[sellerId]
    if (!seller) {
      throw new Error('Seller not found.')
    }

    const hasTransactions = Object.values(data.sellerTransactions).some(
      (transaction) => transaction.sellerId === sellerId
    )
    if (hasTransactions) {
      throw new Error('Sellers with ledger history cannot be deleted.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { [`sellers/${sellerId}`]: null })
    await writeActivity('seller_deleted', 'sellers', `Deleted seller ${seller.name}.`)
  }

  async function recordSellerTransaction(input: SellerTransactionInput) {
    if (!data) {
      return
    }

    const seller = data.sellers[input.sellerId]
    if (!seller) {
      throw new Error('Seller not found.')
    }

    const db = getDatabaseOrThrow()
    const transactionId = createId('seller_txn')
    const now = new Date().toISOString()

    await update(ref(db, 'erp/sellerTransactions'), {
      [transactionId]: {
        id: transactionId,
        sellerId: seller.id,
        sellerName: seller.name,
        date: input.date?.trim() || now,
        itemsTaken: input.itemsTaken?.trim() ?? '',
        takenValue: Math.max(input.takenValue ?? 0, 0),
        cashGiven: Math.max(input.cashGiven ?? 0, 0),
        goodsBroughtDescription: input.goodsBroughtDescription?.trim() ?? '',
        iReceiveAmount: Math.max(input.iReceiveAmount ?? 0, 0),
        theyReceiveAmount: Math.max(input.theyReceiveAmount ?? 0, 0),
        createdAt: now,
      },
    })

    await writeActivity('seller_transaction_recorded', 'sellers', `Recorded a ledger entry for ${seller.name}.`)
  }

  async function deleteSellerTransaction(transactionId: string) {
    if (!data) {
      return
    }

    const transaction = data.sellerTransactions[transactionId]
    if (!transaction) {
      throw new Error('Transaction not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { [`sellerTransactions/${transactionId}`]: null })
    await writeActivity(
      'seller_transaction_deleted',
      'sellers',
      `Removed a ledger entry for ${transaction.sellerName}.`
    )
  }

  /**
   * A new credit sheet line waits for the Authorizer and the Chairman as a ledger entry request.
   * `approved` writes it straight away; only an approved change request does that.
   */
  async function recordCreditLedgerEntry(input: CreditLedgerEntryInput, options: ApplyOptions = {}) {
    if (!data) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }

    if (!options.approved) {
      await submitLedgerEntryRequest(customer, input)
      return
    }

    const db = getDatabaseOrThrow()
    const entryId = createId('credit_entry')
    const now = new Date().toISOString()

    const entry: CreditLedgerEntryRecord = {
      id: entryId,
      customerId: customer.id,
      customerName: customer.name,
      date: input.date?.trim() || now,
      particulars: input.particulars.trim(),
      qty: Math.max(input.qty ?? 0, 0),
      unitPrice: Math.max(input.unitPrice ?? 0, 0),
      debit: Math.max(input.debit ?? 0, 0),
      credit: Math.max(input.credit ?? 0, 0),
      createdAt: now,
    }
    await update(ref(db, 'erp'), {
      ...options.alsoWrite,
      [`creditLedgerEntries/${entryId}`]: entry,
      ...ledgerChanged(customer.id),
    })
    await syncCustomerDue(customer.id)

    notifyTransaction('ledger_entry', entryId)
    await writeActivity('credit_entry_recorded', 'customers', `Recorded a credit sheet entry for ${customer.name}.`)
  }

  async function submitLedgerEntryRequest(customer: CustomerRecord, input: CreditLedgerEntryInput) {
    if (!data || !currentUser) {
      return
    }
    if (!visibleData?.customers[customer.id]) {
      throw new Error('You can only add ledger entries for the clients of your zone.')
    }
    const particulars = input.particulars.trim()
    if (!particulars) {
      throw new Error('Particulars are required.')
    }
    const debit = Math.max(input.debit ?? 0, 0)
    const credit = Math.max(input.credit ?? 0, 0)
    if (!(debit > 0 || credit > 0)) {
      throw new Error('Amount must be greater than zero.')
    }

    const db = getDatabaseOrThrow()
    const id = createId('ledger_request')
    const now = new Date().toISOString()
    const request: LedgerEntryRequestRecord = {
      id,
      customerId: customer.id,
      customerName: customer.name,
      date: input.date?.trim() || now,
      particulars,
      qty: Math.max(input.qty ?? 0, 0),
      unitPrice: Math.max(input.unitPrice ?? 0, 0),
      debit,
      credit,
      status: 'pending',
      zoneId: customerZoneId(customer, toArray(data.zones)),
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }
    await update(ref(db, 'erp/ledgerEntryRequests'), { [id]: request })

    const amount = Math.max(debit, credit).toLocaleString()
    await writeActivity('ledger_entry_submitted', 'customers', `Submitted a ${amount} ledger entry for ${customer.name} for approval.`)
    await writeNotification(
      'Ledger entry awaiting the Authorizer',
      `${currentUser.name} added a ledger entry for ${customer.name}: ${particulars} (${debit > 0 ? 'debit' : 'credit'} ${amount}).`,
      'info',
      stageRoles('authorizer')
    )
  }

  /** The Authorizer accepts it and sends it to the Chairman; the Chairman's approval writes it to the client's ledger. */
  async function reviewLedgerEntryRequest(requestId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }

    const request = data.ledgerEntryRequests[requestId]
    if (!request) {
      throw new Error('Ledger entry not found.')
    }
    const customer = data.customers[request.customerId]
    if (decision === 'approve' && request.authorizedAt && !customer) {
      throw new Error('This client no longer exists. Reject the entry instead.')
    }

    const amount = Math.max(request.debit, request.credit)
    let entryId = ''
    const outcome = await reviewAtStage({
      section: 'ledgerEntryRequests',
      id: requestId,
      record: request,
      noun: 'ledger entry',
      what: `the ${amount.toLocaleString()} ledger entry for ${request.customerName}`,
      decision,
      customerId: request.customerId,
      post: async (approval) => {
        entryId = createId('credit_entry')
        const entry: CreditLedgerEntryRecord = {
          id: entryId,
          customerId: customer.id,
          customerName: customer.name,
          date: request.date,
          particulars: request.particulars,
          qty: request.qty,
          unitPrice: request.unitPrice,
          debit: request.debit,
          credit: request.credit,
          createdAt: new Date().toISOString(),
        }
        await update(ref(getDatabaseOrThrow(), 'erp'), {
          ...approval,
          [`ledgerEntryRequests/${requestId}/entryId`]: entryId,
          [`creditLedgerEntries/${entryId}`]: entry,
          ...ledgerChanged(customer.id),
        })
        await syncCustomerDue(customer.id)
      },
    })
    if (outcome === 'authorized') return

    if (entryId) notifyTransaction('ledger_entry', entryId)
    await writeAuditEntry({
      kind: 'change',
      refId: requestId,
      decision: outcome,
      party: request.customerName,
      summary: [`Ledger entry: ${request.particulars}`, request.authorizedByName && `Authorized by ${request.authorizedByName}`].filter(Boolean).join(' · '),
      amount,
      submittedByName: request.submittedByName,
      submittedByRole: roleNameOf(request.submittedById),
      submittedAt: request.createdAt,
    })
  }

  async function submitDeposit(input: DepositInput) {
    if (!data || !currentUser) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }
    if (!(input.amount > 0)) {
      throw new Error('Amount must be greater than zero.')
    }
    if (!input.method.trim()) {
      throw new Error('Select a payment method.')
    }

    const db = getDatabaseOrThrow()
    const depositId = createId('deposit')
    const now = new Date().toISOString()

    await update(ref(db, 'erp/deposits'), {
      [depositId]: {
        id: depositId,
        customerId: customer.id,
        customerName: customer.name,
        date: input.date?.trim() || now,
        amount: input.amount,
        method: input.method.trim(),
        note: input.note?.trim() ?? '',
        status: 'pending',
        zoneId: customerZoneId(customer, toArray(data.zones)),
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })

    await writeActivity('deposit_submitted', 'customers', `Submitted a ${input.amount.toLocaleString()} deposit for ${customer.name}.`)
    await writeNotification(
      'Deposit awaiting the Authorizer',
      `${currentUser.name} submitted a ${input.amount.toLocaleString()} deposit (${input.method.trim()}) for ${customer.name}.`,
      'info',
      [...stageRoles('authorizer'), 'accountant']
    )
  }

  async function reviewDeposit(depositId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }

    const deposit = data.deposits[depositId]
    if (!deposit) {
      throw new Error('Deposit not found.')
    }

    const customer = data.customers[deposit.customerId]
    let entryId = ''
    const outcome = await reviewAtStage({
      section: 'deposits',
      id: depositId,
      record: deposit,
      noun: 'deposit',
      what: `the ${deposit.amount.toLocaleString()} deposit for ${deposit.customerName}`,
      decision,
      customerId: deposit.customerId,
      // The approved deposit lands on the dealer's sheet on its own date as a ledger entry: money
      // received is a debit, which lowers the balance, the same side as hand-entered deposits.
      post: async (approval) => {
        if (!customer) {
          await update(ref(getDatabaseOrThrow(), 'erp'), approval)
          return
        }
        entryId = createId('credit_entry')
        const entry: CreditLedgerEntryRecord = {
          id: entryId,
          customerId: customer.id,
          customerName: customer.name,
          date: deposit.date,
          particulars: [`Deposit (${deposit.method})`, deposit.note].filter(Boolean).join(' — '),
          qty: 0,
          unitPrice: 0,
          debit: deposit.amount,
          credit: 0,
          createdAt: new Date().toISOString(),
        }
        await update(ref(getDatabaseOrThrow(), 'erp'), {
          ...approval,
          [`deposits/${depositId}/entryId`]: entryId,
          [`creditLedgerEntries/${entryId}`]: entry,
          ...ledgerChanged(customer.id),
        })
        await syncCustomerDue(customer.id)
      },
    })
    if (outcome === 'authorized') return

    if (entryId) notifyTransaction('ledger_entry', entryId)
    await writeAuditEntry({
      kind: 'deposit',
      refId: depositId,
      decision: outcome,
      party: deposit.customerName,
      summary: [deposit.method, deposit.note, deposit.authorizedByName && `Authorized by ${deposit.authorizedByName}`].filter(Boolean).join(' · '),
      amount: deposit.amount,
      submittedByName: deposit.submittedByName,
      submittedByRole: roleNameOf(deposit.submittedById),
      submittedAt: deposit.createdAt,
      edits: deposit.edits,
    })
  }

  async function submitComplaint(input: ComplaintInput) {
    if (!data || !currentUser) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Dealer not found.')
    }
    if (!COMPLAINT_TYPE_LABELS[input.complaintType]) {
      throw new Error('Select the complaint type.')
    }
    const items = cleanLines(input.items, data.products)
    if (!input.problem.trim()) {
      throw new Error('Describe the problem.')
    }
    if (!input.endCustomerName.trim() || !input.endCustomerPhone.trim()) {
      throw new Error('Enter the customer name and phone number.')
    }
    const alreadyReplaced = findAlreadyReplaced(items, toArray(data.replacements))
    if (alreadyReplaced) {
      throw new Error(alreadyReplaced.message)
    }

    const db = getDatabaseOrThrow()
    const complaintId = createId('complaint')
    const now = new Date().toISOString()
    const summary = summarizeLines(items)

    await update(ref(db, 'erp/complaints'), {
      [complaintId]: {
        id: complaintId,
        complaintType: input.complaintType,
        items,
        customerId: customer.id,
        customerName: customer.name,
        productId: summary.productId,
        productName: summary.productName,
        guaranteeDate: summary.guaranteeDate,
        serialNumber: summary.serialNumber,
        problem: input.problem.trim(),
        endCustomerName: input.endCustomerName.trim(),
        endCustomerPhone: input.endCustomerPhone.trim(),
        endCustomerAddress: input.endCustomerAddress.trim(),
        status: 'pending',
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })

    await writeActivity('complaint_submitted', 'support', `Submitted complaint ${complaintRef(complaintId)} for ${summary.productName} (${customer.name}).`)
    await writeNotification(
      'Complaint awaiting approval',
      `${currentUser.name} submitted complaint ${complaintRef(complaintId)} for ${summary.productName} from ${customer.name}.`,
      'info',
      ['admin']
    )
  }

  async function reviewComplaint(complaintId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }
    if (!userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can approve complaints.')
    }

    const complaint = data.complaints[complaintId]
    if (!complaint) {
      throw new Error('Complaint not found.')
    }
    if (complaint.status !== 'pending') {
      throw new Error('This complaint has already been reviewed.')
    }

    const db = getDatabaseOrThrow()
    const now = new Date().toISOString()
    await update(ref(db, `erp/complaints/${complaintId}`), {
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewedById: currentUser.id,
      reviewedByName: currentUser.name,
      reviewedAt: now,
      updatedAt: now,
    })
    await writeActivity(
      decision === 'approve' ? 'complaint_approved' : 'complaint_rejected',
      'support',
      `${decision === 'approve' ? 'Approved' : 'Rejected'} the complaint for ${complaint.productName} (${complaint.customerName}).`
    )
  }

  async function submitComment(input: CommentInput) {
    if (!data || !currentUser) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Dealer not found.')
    }
    if (!input.subject.trim()) {
      throw new Error('Enter a subject.')
    }
    if (!input.comment.trim()) {
      throw new Error('Write the comment.')
    }

    const db = getDatabaseOrThrow()
    const commentId = createId('comment')
    const now = new Date().toISOString()
    const lastNo = Object.values(data.comments ?? {}).reduce((max, item) => {
      const value = Number(String(item.commentNo ?? '').replace(/\D/g, ''))
      return Number.isFinite(value) && value > max ? value : max
    }, 0)
    const commentNo = `CM-${String(lastNo + 1).padStart(4, '0')}`

    await update(ref(db, 'erp/comments'), {
      [commentId]: {
        id: commentId,
        commentNo,
        customerId: customer.id,
        customerName: customer.name,
        subject: input.subject.trim(),
        comment: input.comment.trim(),
        status: 'pending',
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })

    await writeActivity('comment_submitted', 'support', `Submitted comment ${commentNo} for ${customer.name}.`)
    await writeNotification(
      'Comment awaiting authorization',
      `${currentUser.name} submitted comment ${commentNo} for ${customer.name}.`,
      'info',
      ['admin']
    )
  }

  async function reviewComment(commentId: string, decision: 'approve' | 'reject', note = '') {
    if (!data || !currentUser) {
      return
    }
    if (!userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can authorize comments.')
    }

    const comment = data.comments[commentId]
    if (!comment) {
      throw new Error('Comment not found.')
    }
    if (comment.status !== 'pending') {
      throw new Error('This comment has already been reviewed.')
    }

    const db = getDatabaseOrThrow()
    const now = new Date().toISOString()
    await update(ref(db, `erp/comments/${commentId}`), {
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewedById: currentUser.id,
      reviewedByName: currentUser.name,
      reviewedAt: now,
      reviewNote: note.trim(),
      updatedAt: now,
    })
    await writeActivity(
      decision === 'approve' ? 'comment_approved' : 'comment_rejected',
      'support',
      `${decision === 'approve' ? 'Authorized' : 'Rejected'} comment ${comment.commentNo} (${comment.customerName}).`
    )
  }

  async function submitReplacement(input: ReplacementInput) {
    if (!data || !currentUser) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Dealer not found.')
    }
    const items = cleanLines(input.items, data.products, { requireGuarantee: true })
    if (!input.problem.trim()) {
      throw new Error('Describe the problem.')
    }
    const preReplacement = Boolean(input.preReplacement)
    const missingSerial = items.find((line) => !line.serialNumber)
    if (preReplacement && missingSerial) {
      throw new Error(`Enter the SL No. of ${missingSerial.productName} for a pre-replacement, so the unit can be identified later.`)
    }
    const existingReplacements = toArray(data.replacements)
    const complaintId = input.complaintId?.trim() ?? ''
    if (complaintId) {
      const complaint = data.complaints[complaintId]
      if (!complaint) {
        throw new Error('Linked complaint not found.')
      }
      if (complaint.customerId !== customer.id) {
        throw new Error('The linked complaint belongs to a different dealer.')
      }
      if (!isReplacementComplaint(complaint)) {
        throw new Error('Only a Product Return / Replacement complaint can be linked to a replacement.')
      }
      if (complaint.status === 'rejected') {
        throw new Error('The linked complaint was rejected.')
      }
      if (replacementForComplaint(complaintId, existingReplacements)) {
        throw new Error('A replacement has already been given against this complaint.')
      }
    }
    const alreadyReplaced = findAlreadyReplaced(items, existingReplacements)
    if (alreadyReplaced) {
      throw new Error(alreadyReplaced.message)
    }

    const db = getDatabaseOrThrow()
    const replacementId = createId('replacement')
    const now = new Date().toISOString()
    const summary = summarizeLines(items)

    await update(ref(db, 'erp'), {
      // The complaint keeps its own copy of the link so its record shows the replacement.
      ...(complaintId
        ? {
            [`complaints/${complaintId}/replacementId`]: replacementId,
            [`complaints/${complaintId}/replacementStatus`]: 'pending',
            [`complaints/${complaintId}/preReplacement`]: preReplacement,
            [`complaints/${complaintId}/updatedAt`]: now,
          }
        : {}),
      [`replacements/${replacementId}`]: {
        id: replacementId,
        items,
        customerId: customer.id,
        customerName: customer.name,
        productId: summary.productId,
        productName: summary.productName,
        guaranteeDate: summary.guaranteeDate,
        serialNumber: summary.serialNumber,
        problem: input.problem.trim(),
        solution: input.solution?.trim() ?? '',
        note: input.note?.trim() ?? '',
        quantity: summary.quantity,
        courierName: input.courierName?.trim() ?? '',
        ...(complaintId ? { complaintId } : {}),
        ...(preReplacement ? { preReplacement: true } : {}),
        status: 'pending',
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })

    const kind = preReplacement ? 'pre-replacement' : 'replacement'
    const refs = [replacementRef(replacementId), complaintId && `for complaint ${complaintRef(complaintId)}`].filter(Boolean).join(' ')
    await writeActivity('replacement_submitted', 'support', `Submitted ${kind} ${refs}: ${summary.productName} (${customer.name}).`)
    await writeNotification(
      preReplacement ? 'Pre-replacement awaiting approval' : 'Replacement awaiting approval',
      `${currentUser.name} submitted ${kind} ${refs}: ${summary.productName} from ${customer.name}.`,
      'info',
      ['admin']
    )
  }

  async function reviewReplacement(replacementId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }
    if (!userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can approve replacements.')
    }

    const replacement = data.replacements[replacementId]
    if (!replacement) {
      throw new Error('Replacement request not found.')
    }
    if (replacement.status !== 'pending') {
      throw new Error('This replacement request has already been reviewed.')
    }

    const db = getDatabaseOrThrow()
    const now = new Date().toISOString()
    const status = decision === 'approve' ? 'approved' : 'rejected'
    const linkedComplaint = replacement.complaintId ? data.complaints[replacement.complaintId] : null
    await update(ref(db, 'erp'), {
      [`replacements/${replacementId}/status`]: status,
      [`replacements/${replacementId}/reviewedById`]: currentUser.id,
      [`replacements/${replacementId}/reviewedByName`]: currentUser.name,
      [`replacements/${replacementId}/reviewedAt`]: now,
      [`replacements/${replacementId}/updatedAt`]: now,
      ...(linkedComplaint && linkedComplaint.replacementId === replacementId
        ? { [`complaints/${linkedComplaint.id}/replacementStatus`]: status, [`complaints/${linkedComplaint.id}/updatedAt`]: now }
        : {}),
    })
    await writeActivity(
      decision === 'approve' ? 'replacement_approved' : 'replacement_rejected',
      'support',
      `${decision === 'approve' ? 'Approved' : 'Rejected'} replacement ${replacementRef(replacement.id)} for ${replacement.productName} (${replacement.customerName}).${decision === 'approve' ? ' It now waits in Replacement Return for the faulty products.' : ''}`
    )
  }

  async function submitReplacementReturn(input: ReplacementReturnInput) {
    if (!data || !currentUser) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Dealer not found.')
    }
    const items = cleanLines(input.items, data.products)
    if (!input.date) {
      throw new Error('Enter the return date.')
    }

    // Each line may come back against its own replacement (lines without one use the form's link).
    const formReplacementId = input.replacementId?.trim() ?? ''
    const asked = new Map<string, Map<string, number>>()
    for (const line of items) {
      const lineReplacement = line.replacementId || formReplacementId
      if (!lineReplacement) continue
      const perProduct = asked.get(lineReplacement) ?? new Map<string, number>()
      perProduct.set(line.productId, (perProduct.get(line.productId) ?? 0) + line.quantity)
      asked.set(lineReplacement, perProduct)
    }
    for (const [linkedId, perProduct] of asked) {
      const replacement = data.replacements[linkedId]
      if (!replacement) {
        throw new Error('Linked replacement not found.')
      }
      if (replacement.customerId !== customer.id) {
        throw new Error(`Replacement ${replacementRef(linkedId)} belongs to a different dealer.`)
      }
      if (replacement.status !== 'approved') {
        throw new Error(`Faulty products can only be returned against an approved replacement (${replacementRef(linkedId)} is ${replacement.status}).`)
      }
      // Never take back more pieces of a product than the replacement still owes.
      const progress = returnProgress(replacement, toArray(data.replacementReturns))
      for (const [productId, quantity] of perProduct) {
        const owed = progress.lines.find((line) => line.productId === productId)
        const productName = data.products[productId]?.name ?? 'This product'
        if (!owed) {
          throw new Error(`${productName} is not on replacement ${replacementRef(linkedId)}.`)
        }
        if (quantity > owed.outstanding) {
          throw new Error(`${productName}: only ${owed.outstanding} piece(s) are still due back on ${replacementRef(linkedId)}.`)
        }
      }
    }
    const linkedIds = Array.from(asked.keys())
    const replacementId = linkedIds.length === 1 ? linkedIds[0] : ''

    const db = getDatabaseOrThrow()
    const returnId = createId('replacement_return')
    const now = new Date().toISOString()
    const summary = summarizeLines(items)

    await update(ref(db, 'erp/replacementReturns'), {
      [returnId]: {
        id: returnId,
        ...(replacementId ? { replacementId } : {}),
        items,
        customerId: customer.id,
        customerName: customer.name,
        productId: summary.productId,
        productName: summary.productName,
        date: input.date,
        note: input.note?.trim() ?? '',
        quantity: summary.quantity,
        courierName: input.courierName?.trim() ?? '',
        status: 'pending',
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })

    const refs = [returnRef(returnId), linkedIds.length > 0 && `against ${linkedIds.map(replacementRef).join(', ')}`].filter(Boolean).join(' ')
    await writeActivity('replacement_return_submitted', 'support', `Submitted replacement return ${refs}: ${summary.productName} (${customer.name}).`)
    await writeNotification(
      'Replacement return awaiting approval',
      `${currentUser.name} submitted replacement return ${refs}: ${summary.productName} from ${customer.name}.`,
      'info',
      ['admin']
    )
  }

  async function reviewReplacementReturn(returnId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }
    if (!userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can approve replacement returns.')
    }

    const item = data.replacementReturns[returnId]
    if (!item) {
      throw new Error('Replacement return not found.')
    }
    if (item.status !== 'pending') {
      throw new Error('This replacement return has already been reviewed.')
    }

    const db = getDatabaseOrThrow()
    const now = new Date().toISOString()
    await update(ref(db, `erp/replacementReturns/${returnId}`), {
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewedById: currentUser.id,
      reviewedByName: currentUser.name,
      reviewedAt: now,
      updatedAt: now,
    })
    await writeActivity(
      decision === 'approve' ? 'replacement_return_approved' : 'replacement_return_rejected',
      'support',
      `${decision === 'approve' ? 'Approved' : 'Rejected'} replacement return ${returnRef(item.id)}${item.replacementId ? ` (against ${replacementRef(item.replacementId)})` : ''} for ${item.productName} (${item.customerName}).${decision === 'approve' ? ' Added to the replacement sheet.' : ''}`
    )
  }

  function canManageCourierImages() {
    if (!data || !currentUser) return false
    return userRoleIds(currentUser).includes('admin') || hasPermissionCheck(data, currentUser, 'customers.create')
  }

  async function addReturnCourierImage(returnId: string, image: { url: string; publicId: string }) {
    if (!data || !currentUser) {
      return
    }
    if (!canManageCourierImages()) {
      throw new Error('You do not have permission to upload courier images.')
    }
    const item = data.replacementReturns[returnId]
    if (!item) {
      throw new Error('Replacement return not found.')
    }
    if (item.status !== 'approved') {
      throw new Error('Courier images can be added only after the return is approved.')
    }

    const id = createId('courierimg')
    const now = new Date().toISOString()
    await update(ref(getDatabaseOrThrow(), `erp/replacementReturns/${returnId}`), {
      [`courierImages/${id}`]: {
        id,
        url: image.url,
        publicId: image.publicId,
        uploadedById: currentUser.id,
        uploadedByName: currentUser.name,
        uploadedAt: now,
      },
      updatedAt: now,
    })
    await writeActivity(
      'replacement_return_courier_image_added',
      'support',
      `Uploaded a courier image on replacement return ${returnRef(item.id)} (${item.customerName}).`
    )
  }

  async function removeReturnCourierImage(returnId: string, imageId: string) {
    if (!data || !currentUser) {
      return
    }
    if (!canManageCourierImages()) {
      throw new Error('You do not have permission to remove courier images.')
    }
    const item = data.replacementReturns[returnId]
    const image = item?.courierImages?.[imageId]
    if (!item || !image) {
      throw new Error('Courier image not found.')
    }

    await update(ref(getDatabaseOrThrow(), `erp/replacementReturns/${returnId}`), {
      [`courierImages/${imageId}`]: null,
      updatedAt: new Date().toISOString(),
    })
    // The record is gone either way; a file left in storage is only clutter.
    await deleteCloudinaryImage(image.publicId).catch(() => undefined)
    await writeActivity(
      'replacement_return_courier_image_removed',
      'support',
      `Removed a courier image from replacement return ${returnRef(item.id)} (${item.customerName}).`
    )
  }

  /** Keeps (or clears) a note on a product still due back from an approved replacement. */
  async function saveReturnComment(replacementId: string, productId: string, text: string) {
    if (!data || !currentUser) {
      return
    }
    const replacement = data.replacements[replacementId]
    if (!replacement) {
      throw new Error('Replacement not found.')
    }
    if (!lineItems(replacement).some((line) => line.productId === productId)) {
      throw new Error('That product is not on this replacement.')
    }
    const trimmed = text.trim().slice(0, 500)
    const now = new Date().toISOString()
    await update(ref(getDatabaseOrThrow(), `erp/replacements/${replacementId}`), {
      [`returnComments/${productId}`]: trimmed ? { text: trimmed, byId: currentUser.id, byName: currentUser.name, at: now } : null,
      updatedAt: now,
    })
  }

  /** Adds a line to a supplier's product return sheet: products sent back, or replacements received. */
  async function saveSupplierReturn(input: SupplierReturnInput) {
    if (!data || !currentUser) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'suppliers.edit') && !hasPermissionCheck(data, currentUser, 'suppliers.create')) {
      throw new Error('You do not have permission to update the supplier return sheet.')
    }

    const supplier = data.suppliers[input.supplierId]
    if (!supplier) {
      throw new Error('Select a supplier.')
    }
    const product = input.productId ? data.products[input.productId] : null
    const productName = (product?.name ?? input.productName).trim()
    if (!productName) {
      throw new Error('Enter the product.')
    }
    const quantity = Math.floor(Number(input.quantity))
    if (!(quantity >= 1)) {
      throw new Error('Quantity must be at least 1.')
    }
    if (!input.date) {
      throw new Error('Enter the date.')
    }

    const db = getDatabaseOrThrow()
    const id = createId('supplier_return')
    const now = new Date().toISOString()
    await update(ref(db, 'erp/supplierReturns'), {
      [id]: {
        id,
        supplierId: supplier.id,
        supplierName: supplier.name,
        direction: input.direction,
        productId: product?.id ?? '',
        productName,
        quantity,
        date: input.date,
        note: input.note?.trim() ?? '',
        serialNumber: input.serialNumber?.trim() ?? '',
        courierName: input.courierName?.trim() ?? '',
        problem: input.problem?.trim() ?? '',
        solution: input.solution?.trim() ?? '',
        damageProductId: input.damageProductId && data.damageProducts[input.damageProductId] ? input.damageProductId : '',
        createdById: currentUser.id,
        createdByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })
    await writeActivity(
      input.direction === 'sent' ? 'supplier_return_sent' : 'supplier_return_received',
      'suppliers',
      input.direction === 'sent'
        ? `Returned ${quantity} x ${productName} to ${supplier.name}.`
        : `Received ${quantity} x ${productName} as replacement from ${supplier.name}.`
    )
  }

  async function deleteSupplierReturn(returnId: string) {
    if (!data || !currentUser) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'suppliers.delete')) {
      throw new Error('You do not have permission to delete supplier return entries.')
    }

    const item = data.supplierReturns[returnId]
    if (!item) {
      throw new Error('Return entry not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/supplierReturns'), { [returnId]: null })
    await writeActivity('supplier_return_deleted', 'suppliers', `Removed a return entry of ${item.quantity} x ${item.productName} (${item.supplierName}).`)
  }

  /** Saves the supply terms (start date, promised supply value, notes) for one product of a supplier. */
  async function saveSupplierProductTerm(input: SupplierProductTermInput) {
    if (!data || !currentUser) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'suppliers.edit') && !hasPermissionCheck(data, currentUser, 'suppliers.create')) {
      throw new Error('You do not have permission to update supplier products.')
    }

    const supplier = data.suppliers[input.supplierId]
    if (!supplier) {
      throw new Error('Select a supplier.')
    }
    const product = input.productId ? data.products[input.productId] : null
    const productName = (product?.name ?? input.productName).trim()
    if (!productName) {
      throw new Error('Enter the product.')
    }
    const supplyValue = Number(input.supplyValue ?? 0)
    if (!Number.isFinite(supplyValue) || supplyValue < 0) {
      throw new Error('Supply value cannot be negative.')
    }

    const existing = input.id ? data.supplierProductTerms[input.id] : null
    const db = getDatabaseOrThrow()
    const id = existing?.id ?? createId('supplier_term')
    const now = new Date().toISOString()
    await update(ref(db, 'erp/supplierProductTerms'), {
      [id]: {
        id,
        supplierId: supplier.id,
        productId: product?.id ?? '',
        productName,
        startDate: input.startDate ?? '',
        supplyValue,
        notes: input.notes?.trim() ?? '',
        updatedById: currentUser.id,
        updatedByName: currentUser.name,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      },
    })
    await writeActivity('supplier_terms_saved', 'suppliers', `Updated supply terms for ${productName} (${supplier.name}).`)
  }

  async function deleteSupplierProductTerm(termId: string) {
    if (!data || !currentUser) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'suppliers.delete')) {
      throw new Error('You do not have permission to delete supplier products.')
    }
    const item = data.supplierProductTerms[termId]
    if (!item) {
      throw new Error('Supplier product not found.')
    }
    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/supplierProductTerms'), { [termId]: null })
    await writeActivity('supplier_terms_deleted', 'suppliers', `Removed supply terms for ${item.productName}.`)
  }

  /** Files an uploaded document in a supplier's document library. */
  async function saveSupplierDocument(input: SupplierDocumentInput) {
    if (!data || !currentUser) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'suppliers.edit') && !hasPermissionCheck(data, currentUser, 'suppliers.create')) {
      throw new Error('You do not have permission to add supplier documents.')
    }

    const supplier = data.suppliers[input.supplierId]
    if (!supplier) {
      throw new Error('Select a supplier.')
    }
    const title = input.title.trim()
    if (!title) {
      throw new Error('Enter the document name.')
    }
    if (!input.url || !input.publicId) {
      throw new Error('Upload the document file.')
    }

    const db = getDatabaseOrThrow()
    const id = createId('supplier_document')
    const now = new Date().toISOString()
    await update(ref(db, 'erp/supplierDocuments'), {
      [id]: {
        id,
        supplierId: supplier.id,
        supplierName: supplier.name,
        title,
        category: input.category,
        url: input.url,
        publicId: input.publicId,
        fileName: input.fileName,
        documentDate: input.documentDate ?? '',
        note: input.note?.trim() ?? '',
        createdById: currentUser.id,
        createdByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })
    await writeActivity('supplier_document_added', 'suppliers', `Added document "${title}" for ${supplier.name}.`)
  }

  async function deleteSupplierDocument(documentId: string) {
    if (!data || !currentUser) {
      return
    }
    if (!hasPermissionCheck(data, currentUser, 'suppliers.delete')) {
      throw new Error('You do not have permission to delete supplier documents.')
    }

    const item = data.supplierDocuments[documentId]
    if (!item) {
      throw new Error('Document not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/supplierDocuments'), { [documentId]: null })
    // The record is gone either way; a file left in storage is only clutter.
    await deleteCloudinaryImage(item.publicId).catch(() => undefined)
    await writeActivity('supplier_document_deleted', 'suppliers', `Removed document "${item.title}" (${item.supplierName}).`)
  }

  function bankAccountLabel(accountId: string) {
    const account = data?.bankAccounts[accountId]
    return account ? `${account.bankName} — ${account.accountName} (${account.accountNumber})` : ''
  }

  async function saveBankAccount(input: BankAccountInput, accountId?: string) {
    if (!data || !currentUser) {
      return
    }
    if (!userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can manage bank accounts.')
    }

    const bankName = input.bankName.trim()
    const accountName = input.accountName.trim()
    const accountNumber = input.accountNumber.trim()
    if (!bankName || !accountName || !accountNumber) {
      throw new Error('Bank name, account holder name, and account number are required.')
    }

    const existing = accountId ? data.bankAccounts[accountId] : null
    if (accountId && !existing) {
      throw new Error('Bank account not found.')
    }

    const db = getDatabaseOrThrow()
    const id = existing?.id ?? createId('bank')
    const now = new Date().toISOString()
    await update(ref(db, 'erp/bankAccounts'), {
      [id]: {
        id,
        side: input.side,
        bankName,
        accountName,
        accountNumber,
        branch: input.branch?.trim() ?? '',
        routingNumber: input.routingNumber?.trim() ?? '',
        supplierId: input.side === 'receiver' ? input.supplierId ?? '' : '',
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      },
    })
    await writeActivity(
      existing ? 'bank_account_updated' : 'bank_account_created',
      'finance',
      `${existing ? 'Updated' : 'Added'} bank account ${bankName} (${accountNumber}).`
    )
  }

  async function deleteBankAccount(accountId: string) {
    if (!data || !currentUser) {
      return
    }
    if (!userRoleIds(currentUser).includes('admin')) {
      throw new Error('Only an admin can manage bank accounts.')
    }

    const account = data.bankAccounts[accountId]
    if (!account) {
      throw new Error('Bank account not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/bankAccounts'), { [accountId]: null })
    await writeActivity('bank_account_deleted', 'finance', `Removed bank account ${account.bankName} (${account.accountNumber}).`)
  }

  async function submitSupplierPayment(input: SupplierPaymentInput) {
    if (!data || !currentUser) {
      return
    }

    const supplier = data.suppliers[input.supplierId]
    if (!supplier) {
      throw new Error('Supplier not found.')
    }
    if (!(input.amount > 0)) {
      throw new Error('Amount must be greater than zero.')
    }
    const isGoods = input.method === 'goods'
    const goodsProduct = isGoods && input.goodsProductId ? data.products[input.goodsProductId] : null
    const goodsProductName = isGoods ? (goodsProduct?.name ?? input.goodsProductName ?? '').trim() : ''
    const goodsQuantity = isGoods ? Number(input.goodsQuantity ?? 0) : 0
    const goodsUnitPrice = isGoods ? Number(input.goodsUnitPrice ?? 0) : 0
    if (isGoods) {
      if (!goodsProductName) throw new Error('Enter the product given.')
      if (!(goodsQuantity > 0)) throw new Error('Quantity must be greater than zero.')
      if (!(goodsUnitPrice > 0)) throw new Error('Unit price must be greater than zero.')
      if (!input.deliveryAddress?.trim()) throw new Error('Enter the delivery address.')
      if (!input.receiverPhone?.trim()) throw new Error('Enter the receiver phone number.')
    }
    // Goods from the product list leave a warehouse when the payment gets final approval.
    const goodsWarehouse = goodsProduct ? data.warehouses[input.goodsWarehouseId ?? ''] : null
    if (goodsProduct) {
      if (!goodsWarehouse) throw new Error('Select the warehouse the goods are sent from.')
      if (!Number.isInteger(goodsQuantity)) throw new Error('Enter a whole quantity for a stock product.')
      const onShelf = stockInWarehouse(goodsProduct, goodsWarehouse.id)
      if (goodsQuantity > onShelf) throw new Error(`Only ${onShelf} of ${goodsProduct.name} in ${goodsWarehouse.name}.`)
    }
    // Goods: the amount is always quantity × unit price.
    const amount = isGoods ? Math.round(goodsQuantity * goodsUnitPrice * 100) / 100 : input.amount
    const purpose = input.purpose.trim() || (isGoods ? `Goods: ${goodsProductName} × ${goodsQuantity}` : '')
    if (!purpose) {
      throw new Error('Enter the purpose of the payment.')
    }

    const isBank = input.method === 'bank'
    const fromAccountId = isBank ? input.fromAccountId ?? '' : ''
    const isCashDeposit = fromAccountId === 'cash'
    const toAccountId = isBank ? input.toAccountId ?? '' : ''
    if (isBank) {
      if (!isCashDeposit && !data.bankAccounts[fromAccountId]) {
        throw new Error('Select the bank the payment is sent from.')
      }
      if (!data.bankAccounts[toAccountId]) {
        throw new Error('Select the receiving bank.')
      }
      if (!input.sendingType?.trim()) {
        throw new Error('Select the sending type.')
      }
    } else if (!isGoods && !input.cashReceiver?.trim()) {
      throw new Error('Enter who received the cash.')
    }
    if ((input.method === 'cash' || isCashDeposit) && !input.proofUrl) {
      throw new Error('Attach a deposit proof (voucher or slip).')
    }

    const db = getDatabaseOrThrow()
    const paymentId = createId('supplier_payment')
    const now = new Date().toISOString()

    await update(ref(db, 'erp/supplierPayments'), {
      [paymentId]: {
        id: paymentId,
        supplierId: supplier.id,
        supplierName: supplier.name,
        date: input.date?.trim() || now,
        method: input.method,
        fromAccountId,
        fromLabel: isCashDeposit ? 'Cash deposit' : bankAccountLabel(fromAccountId),
        toAccountId,
        toLabel: bankAccountLabel(toAccountId),
        sendingType: isBank ? input.sendingType?.trim() ?? '' : '',
        cashReceiver: input.method === 'cash' ? input.cashReceiver?.trim() ?? '' : '',
        proofUrl: input.proofUrl ?? '',
        proofPublicId: input.proofPublicId ?? '',
        amount,
        purpose,
        note: input.note?.trim() ?? '',
        ...(isGoods
          ? {
              goodsProductId: goodsProduct?.id ?? '',
              goodsProductName,
              goodsQuantity,
              goodsUnitPrice,
              goodsWarehouseId: goodsWarehouse?.id ?? '',
              goodsWarehouseName: goodsWarehouse?.name ?? '',
              deliveryAddress: input.deliveryAddress?.trim() ?? '',
              receiverPhone: input.receiverPhone?.trim() ?? '',
            }
          : {}),
        status: 'pending',
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        createdAt: now,
        updatedAt: now,
      },
    })

    await writeActivity('supplier_payment_submitted', 'suppliers', `Submitted a ${amount.toLocaleString()} payment to ${supplier.name}.`)
    await writeNotification(
      'Supplier payment awaiting the Authorizer',
      `${currentUser.name} submitted a ${amount.toLocaleString()} ${input.method} payment to ${supplier.name}.`,
      'info',
      [...stageRoles('authorizer'), 'accountant']
    )
  }

  /** The Authorizer accepts it, then the final approval puts it on the supplier's sheet on its own date. */
  async function reviewSupplierPayment(paymentId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }

    const payment = data.supplierPayments[paymentId]
    if (!payment) {
      throw new Error('Payment not found.')
    }

    const outcome = await reviewAtStage({
      section: 'supplierPayments',
      id: paymentId,
      record: payment,
      noun: 'payment',
      what: `the ${payment.amount.toLocaleString()} payment to ${payment.supplierName}`,
      decision,
      // Goods from the product list leave their warehouse in the same write as the approval.
      post:
        payment.method === 'goods' && payment.goodsProductId
          ? async (approval) => {
              const productId = payment.goodsProductId ?? ''
              const warehouseId = payment.goodsWarehouseId ?? ''
              if (!data.products[productId] || !data.warehouses[warehouseId]) {
                throw new Error('The product or its warehouse no longer exists. Reject the payment instead.')
              }
              const { updates, movements } = planStockMoves(
                data.products,
                [
                  stockMove('goods_payment', productId, payment.goodsQuantity ?? 0, {
                    warehouseId,
                    date: payment.date,
                    ref: { kind: 'supplier_payment', id: paymentId, label: `Goods payment to ${payment.supplierName}` },
                  }),
                ],
                { now: new Date().toISOString(), warehouses: data.warehouses, by: stockBy() }
              )
              await update(ref(getDatabaseOrThrow()), withStockHistory({ ...approval, ...updates }, movements))
            }
          : undefined,
    })
    if (outcome === 'authorized') return

    if (outcome === 'approved') notifyTransaction('supplier_payment', paymentId)
    await writeAuditEntry({
      kind: 'supplier_payment',
      refId: paymentId,
      decision: outcome,
      party: payment.supplierName,
      summary: [
        supplierPaymentMethodLabel(payment),
        payment.purpose,
        payment.authorizedByName && `Authorized by ${payment.authorizedByName}`,
      ]
        .filter(Boolean)
        .join(' · '),
      amount: payment.amount,
      submittedByName: payment.submittedByName,
      submittedByRole: roleNameOf(payment.submittedById),
      submittedAt: payment.createdAt,
      edits: payment.edits,
    })
  }

  function roleNameOf(userId: string) {
    const user = data?.users[userId]
    return user ? userRoleNames(data?.roles, user) : ''
  }

  function editSummaries(edits: SubmissionEdit[] | undefined) {
    return (edits ?? []).map((edit) => `Edited by ${edit.byName}${edit.byRole ? ` (${edit.byRole})` : ''}: ${edit.changes.map((change) => change.field).join(', ')}`)
  }

  /** Adds a reviewed submission to the Daily Audit, stamped with the reviewing admin. */
  async function writeAuditEntry(
    entry: Omit<AuditEntryRecord, 'id' | 'day' | 'reviewedByName' | 'reviewedByRole' | 'reviewedAt' | 'edits'> & { edits?: SubmissionEdit[] }
  ) {
    if (!currentUser) {
      return
    }

    const db = getDatabaseOrThrow()
    const id = createId('audit')
    const now = new Date()
    await update(ref(db, 'erp/auditLog'), {
      [id]: {
        ...entry,
        id,
        day: dayKey(now),
        reviewedByName: currentUser.name,
        reviewedByRole: roleNameOf(currentUser.id),
        reviewedAt: now.toISOString(),
        edits: editSummaries(entry.edits),
      },
    })
  }

  /** Files a create, edit or delete that waits for the Authorizer and then the final approval. */
  async function requestChange(
    kind: ChangeRequestKind,
    action: ChangeRequestAction,
    targetId: string,
    targetName: string,
    input?: ChangeRequestRecord['input']
  ) {
    if (!currentUser) {
      throw new Error('You need to log in first.')
    }

    const db = getDatabaseOrThrow()
    const id = createId('change')
    const now = new Date().toISOString()
    const request: ChangeRequestRecord = {
      id,
      kind,
      action,
      targetId,
      targetName,
      // The database refuses undefined values, which optional form fields leave behind.
      ...(input ? { input: JSON.parse(JSON.stringify(input)) } : {}),
      status: 'pending',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }

    const what = `${CHANGE_ACTION_LABELS[action]} ${CHANGE_KIND_LABELS[kind]}`
    await update(ref(db, 'erp/changeRequests'), { [id]: request })
    await writeActivity('change_requested', 'approvals', `Asked to ${what} ${targetName}.`)
    await writeNotification('Change awaiting the Authorizer', `${currentUser.name} asked to ${what} ${targetName}.`, 'info', stageRoles('authorizer'))
  }

  /** The final approval applies the requested change as it was asked; rejecting leaves everything as it was. */
  async function reviewChangeRequest(requestId: string, decision: 'approve' | 'reject') {
    if (!data || !currentUser) {
      return
    }

    const request = data.changeRequests[requestId]
    if (!request) {
      throw new Error('Change request not found.')
    }

    const what = `${CHANGE_ACTION_LABELS[request.action]} ${CHANGE_KIND_LABELS[request.kind]}`
    const input = request.input
    const targets: Record<ChangeRequestKind, Record<string, unknown>> = {
      customer: data.customers,
      supplier: data.suppliers,
      credit_entry: data.creditLedgerEntries,
      expense: data.expenses,
    }
    if (decision === 'approve' && request.authorizedAt && request.action !== 'create' && !targets[request.kind][request.targetId]) {
      throw new Error(`This ${CHANGE_KIND_LABELS[request.kind]} no longer exists. Reject the change instead.`)
    }

    // A dealer's change goes to an Authorizer of the dealer's zone.
    const customerId =
      request.kind === 'customer'
        ? request.targetId || undefined
        : request.kind === 'credit_entry'
          ? request.action === 'delete'
            ? data.creditLedgerEntries[request.targetId]?.customerId
            : (input as CreditLedgerEntryInput | undefined)?.customerId
          : undefined

    let amount = 0
    if (request.kind === 'credit_entry') {
      const entry = request.action === 'delete' ? data.creditLedgerEntries[request.targetId] : (input as CreditLedgerEntryInput | undefined)
      amount = Math.max(entry?.debit ?? 0, entry?.credit ?? 0)
    } else if (request.kind === 'expense') {
      amount = request.action === 'delete' ? data.expenses[request.targetId]?.amount ?? 0 : (input as ExpenseInput | undefined)?.amount ?? 0
    }

    const outcome = await reviewAtStage({
      section: 'changeRequests',
      id: requestId,
      record: request,
      noun: 'change',
      what: `${request.submittedByName}'s request to ${what} ${request.targetName}`,
      decision,
      customerId,
      post: async (approval) => {
        const approved = { approved: true, alsoWrite: approval }
        if (request.kind === 'customer') {
          if (request.action === 'delete') await deleteCustomer(request.targetId, approved)
          else await saveCustomer(input as CustomerInput, request.targetId || undefined, approved)
        } else if (request.kind === 'supplier') {
          if (request.action === 'delete') await deleteSupplier(request.targetId, approved)
          else await saveSupplier(input as SupplierInput, request.targetId || undefined, approved)
        } else if (request.kind === 'credit_entry') {
          if (request.action === 'delete') await deleteCreditLedgerEntry(request.targetId, approved)
          else await recordCreditLedgerEntry(input as CreditLedgerEntryInput, approved)
        } else if (request.action === 'delete') {
          await deleteExpense(request.targetId, approved)
        } else {
          await saveExpense(input as ExpenseInput, request.targetId || undefined, {
            ...approved,
            submitter: { id: request.submittedById, name: request.submittedByName },
          })
        }
      },
    })
    if (outcome === 'authorized') return

    await writeAuditEntry({
      kind: 'change',
      refId: requestId,
      decision: outcome,
      party: request.targetName,
      summary: [`${what[0].toUpperCase()}${what.slice(1)}`, request.authorizedByName && `Authorized by ${request.authorizedByName}`].filter(Boolean).join(' · '),
      amount,
      submittedByName: request.submittedByName,
      submittedByRole: roleNameOf(request.submittedById),
      submittedAt: request.createdAt,
    })
  }

  /** An edit after the Authorizer accepted a submission sends it back to them, so the final approval never sees unchecked changes. */
  function authorizationReset(record: { authorizedAt?: string }) {
    return record.authorizedAt ? { authorizedById: null, authorizedByName: null, authorizedAt: null } : {}
  }

  function requireAdminUser(action: string) {
    if (!currentUser || !userRoleIds(currentUser).includes('admin')) {
      throw new Error(`Only an admin can ${action}.`)
    }
    return currentUser
  }

  /**
   * The stage a submission is at, once the signed-in user is allowed to act on it there: someone
   * with the authorize permission first (for a dealer's item, an Authorizer of the dealer's zone),
   * then someone with the final-approval permission. Nobody reviews their own submission, and the
   * final approval has to come from someone other than the Authorizer.
   */
  function requireApprovalStage(record: { status?: string; authorizedAt?: string } & ApprovalParticipants, noun: string, customerId?: string) {
    if (!data || !currentUser) {
      throw new Error('ERP data not loaded yet.')
    }
    const stage = approvalStage(record)
    if (!stage) {
      throw new Error(`This ${noun} has already been reviewed.`)
    }
    const blocked = approvalBlockReason(data, currentUser, stage, record)
    if (blocked) {
      throw new Error(blocked)
    }
    if (stage === 'authorizer' && customerId && !userRoleIds(currentUser).includes('admin')) {
      const zones = toArray(data.zones)
      const scope = accessScopeFor(currentUser, zones, effectiveRole(data.roles, currentUser), toArray(data.users), toArray(data.depots))
      const customer = data.customers[customerId]
      if (scope && (!customer || !customerInScope(customer, zones, scope))) {
        throw new Error(`This ${noun} is from a zone you do not authorize.`)
      }
    }
    return stage
  }

  /** Role ids that act at the stage, for notifications. */
  function stageRoles(stage: ApprovalStage) {
    return rolesForStage(data?.roles, stage)
  }

  /**
   * Moves a submission past the stage it was read at, in a transaction: if someone else acted on
   * it in the meantime nothing is written, so two reviewers at once can never both pass it (and
   * post it twice).
   */
  async function claimStage(section: ApprovalSection, id: string, stage: ApprovalStage, changes: Record<string, unknown>) {
    const result = await runTransaction(ref(getDatabaseOrThrow(), `erp/${section}/${id}`), (current: { status?: string; authorizedAt?: string; reviewLock?: { at: string } } | null) => {
      if (!current) return current
      if (approvalStage(current) !== stage) return undefined
      // A final approval in progress elsewhere holds the record until it posts (or the lock goes stale).
      if (current.reviewLock && Date.now() - Date.parse(current.reviewLock.at) < REVIEW_LOCK_MS) return undefined
      return { ...current, ...changes }
    })
    if (!result.committed || !result.snapshot.exists()) {
      throw new Error('Someone else has just reviewed this. Check where it stands now.')
    }
  }

  /**
   * One review of a submission. Approving at the Authorizer stage sends it to the final approver;
   * the final approval runs `post`, which writes it to the sheets, balances and stock together with
   * its approved status. Rejecting at either stage changes nothing else and tells the submitter.
   */
  async function reviewAtStage<T extends { status?: string; authorizedAt?: string } & ApprovalParticipants>(options: {
    section: ApprovalSection
    id: string
    record: T
    noun: string
    /** "the 5,000 deposit for Dealer", for activity and notifications. */
    what: string
    decision: 'approve' | 'reject'
    customerId?: string
    /**
     * Writes the approved submission to the sheets, balances and stock. It must save `approval`
     * (the submission's approved status) in the same update, so both land together or not at all.
     */
    post?: (approval: Record<string, unknown>) => Promise<void>
  }): Promise<'authorized' | 'approved' | 'rejected'> {
    const { section, id, record, noun, what, decision, customerId, post } = options
    if (!currentUser) {
      throw new Error('You need to log in first.')
    }
    const stage = requireApprovalStage(record, noun, customerId)
    const now = new Date().toISOString()
    const stamp = SECTIONS_WITHOUT_UPDATED_AT.includes(section) ? {} : { updatedAt: now }
    const label = APPROVAL_SECTION_LABELS[section]
    const submitterId = record.submittedById || record.createdBy || ''

    if (stage === 'authorizer' && decision === 'approve') {
      await claimStage(section, id, stage, { authorizedById: currentUser.id, authorizedByName: currentUser.name, authorizedAt: now, ...stamp })
      await writeActivity(`${label.action}_authorized`, label.module, `Authorized ${what}; sent for final approval.`)
      await writeNotification('Awaiting final approval', `${currentUser.name} authorized ${what}.`, 'info', stageRoles('chairman'))
      return 'authorized'
    }

    const reviewed = { reviewedById: currentUser.id, reviewedByName: currentUser.name, reviewedAt: now, ...stamp }
    if (decision === 'reject') {
      await claimStage(section, id, stage, { status: 'rejected', ...reviewed })
      await writeActivity(`${label.action}_rejected`, label.module, `Rejected ${what}.`)
      await writeNotification(
        `${label.title} rejected`,
        `${currentUser.name} rejected ${what}${stage === 'authorizer' ? '' : ' at final approval'}.`,
        'warning',
        undefined,
        submitterId ? [submitterId] : undefined
      )
      return 'rejected'
    }

    // Lock it while posting, then write the approval in the same update as the posting, so it is
    // never approved without being posted (or posted twice).
    await claimStage(section, id, stage, { reviewLock: { by: currentUser.id, at: now } })
    const approval: Record<string, unknown> = {
      [`${section}/${id}/status`]: 'approved',
      [`${section}/${id}/reviewLock`]: null,
      ...Object.fromEntries(Object.entries(reviewed).map(([field, value]) => [`${section}/${id}/${field}`, value])),
    }
    try {
      if (post) await post(approval)
      else await update(ref(getDatabaseOrThrow(), 'erp'), approval)
    } catch (reason) {
      // Nothing was posted, so it is free for the final approval again.
      await update(ref(getDatabaseOrThrow(), `erp/${section}/${id}`), { reviewLock: null })
      throw reason
    }
    await writeActivity(`${label.action}_approved`, label.module, `Approved ${what}.`)
    if (submitterId) {
      await writeNotification(`${label.title} approved`, `${currentUser.name} gave final approval to ${what}.`, 'info', undefined, [submitterId])
    }
    return 'approved'
  }

  /** Prices the lines of an order request and works out its due and credit-limit standing. */
  function priceOrderRequest(customer: CustomerRecord, items: OrderRequestEdit['items'], paidInput: number, discountInput = 0) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }
    if (!items.length) {
      throw new Error('Add at least one product.')
    }

    const orderItems = items.map((item) => {
      const product = data.products[item.productId]
      if (!product) throw new Error('Product not found.')
      if (!(item.quantity > 0)) throw new Error(`Quantity for ${product.name} must be greater than zero.`)
      if (item.unitPrice < 0) throw new Error(`Price for ${product.name} cannot be negative.`)
      return {
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        purchasePrice: product.purchasePrice,
        ...(item.quantityPrice && (item.tierMinQty ?? 0) > 1 ? { quantityPrice: true, tierMinQty: item.tierMinQty } : {}),
        ...(item.cashPrice ? { cashPrice: true } : {}),
      }
    })
    const subtotal = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    const discount = Math.min(Math.max(discountInput, 0), subtotal)
    const total = subtotal - discount
    const paid = Math.min(Math.max(paidInput, 0), total)
    const due = total - paid
    const creditLimit = customer.creditLimit ?? 0
    const overCreditLimit = creditLimit > 0 && receivableOf(dueFromLedger(customer.id)) + due > creditLimit
    return { items: orderItems, subtotal, discount, total, paid, due, overCreditLimit }
  }

  async function submitOrderRequest(input: OrderInput) {
    if (!data || !currentUser) {
      return
    }

    const customer = data.customers[input.customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }
    const employee = input.employeeId ? data.employees[input.employeeId] : null
    if (input.employeeId && !employee) {
      throw new Error('Employee not found.')
    }

    const priced = priceOrderRequest(customer, input.items, input.paid, input.discount)
    if (priced.overCreditLimit && data.settings.blockOverLimitOrders) {
      throw new Error(`This order takes ${customer.name} over their credit limit, and over-limit orders are blocked.`)
    }

    const db = getDatabaseOrThrow()
    const id = createId('order_request')
    const now = new Date().toISOString()
    await update(ref(db, 'erp/orderRequests'), {
      [id]: {
        id,
        customerId: customer.id,
        customerName: customer.name,
        employeeId: employee?.id ?? '',
        employeeName: employee?.name ?? '',
        ...priced,
        saleType: input.saleType === 'cash' ? 'cash' : 'credit',
        orderDate: input.orderDate?.trim() || now,
        deliveryDate: input.deliveryDate,
        courierName: input.courierName?.trim() ?? '',
        paymentDueDate: input.paymentDueDate?.trim() ?? '',
        dueReference: input.dueReference ?? '',
        billNumber: input.billNumber?.trim() ?? '',
        status: 'pending',
        zoneId: customerZoneId(customer, toArray(data.zones)),
        submittedById: currentUser.id,
        submittedByName: currentUser.name,
        submittedByRole: roleNameOf(currentUser.id),
        createdAt: now,
        updatedAt: now,
      },
    })

    await writeActivity('order_request_submitted', 'sales', `Submitted an order of ${priced.total.toLocaleString()} for ${customer.name} for approval.`)
    await writeNotification(
      priced.overCreditLimit ? 'Over-limit order awaiting the Authorizer' : 'Order awaiting the Authorizer',
      `${currentUser.name} submitted a ${priced.total.toLocaleString()} order for ${customer.name}${priced.overCreditLimit ? ' over their credit limit' : ''}.`,
      priced.overCreditLimit ? 'warning' : 'info',
      stageRoles('authorizer')
    )
  }

  async function editOrderRequest(requestId: string, edit: OrderRequestEdit) {
    const editor = requireAdminUser('edit orders')
    const request = data?.orderRequests[requestId]
    if (!data || !request) {
      throw new Error('Order not found.')
    }
    if (request.status !== 'pending') {
      throw new Error('Only orders awaiting approval can be edited.')
    }
    const customer = data.customers[request.customerId]
    if (!customer) {
      throw new Error('Customer not found.')
    }

    const priced = priceOrderRequest(customer, edit.items, edit.paid, request.discount)
    const changes: SubmissionEdit['changes'] = []
    const productIds = new Set([...request.items.map((item) => item.productId), ...priced.items.map((item) => item.productId)])
    productIds.forEach((productId) => {
      const before = request.items.find((item) => item.productId === productId)
      const after = priced.items.find((item) => item.productId === productId)
      const name = after?.productName ?? before?.productName ?? productId
      if (!before || !after) {
        changes.push({
          field: `${name}`,
          from: before ? `${before.quantity} × ${before.unitPrice}` : 'not in order',
          to: after ? `${after.quantity} × ${after.unitPrice}` : 'removed',
        })
        return
      }
      if (before.quantity !== after.quantity) changes.push({ field: `${name} quantity`, from: String(before.quantity), to: String(after.quantity) })
      if (before.unitPrice !== after.unitPrice) changes.push({ field: `${name} price`, from: String(before.unitPrice), to: String(after.unitPrice) })
    })
    if (request.paid !== priced.paid) changes.push({ field: 'Debit', from: String(request.paid), to: String(priced.paid) })
    if (request.deliveryDate.slice(0, 10) !== edit.deliveryDate.slice(0, 10)) {
      changes.push({ field: 'Delivery date', from: request.deliveryDate.slice(0, 10), to: edit.deliveryDate.slice(0, 10) })
    }
    if (request.courierName !== edit.courierName.trim()) changes.push({ field: 'Courier', from: request.courierName, to: edit.courierName.trim() })
    if (!changes.length) {
      throw new Error('Nothing was changed.')
    }

    const now = new Date().toISOString()
    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/orderRequests/${requestId}`), {
      ...priced,
      deliveryDate: edit.deliveryDate,
      courierName: edit.courierName.trim(),
      edits: [...(request.edits ?? []), { byId: editor.id, byName: editor.name, byRole: roleNameOf(editor.id), at: now, changes }],
      ...authorizationReset(request),
      updatedAt: now,
    })
    await writeActivity('order_request_edited', 'sales', `Edited the order for ${request.customerName}: ${changes.map((change) => change.field).join(', ')}.`)
  }

  async function reviewOrderRequest(requestId: string, decision: 'approve' | 'reject') {
    const request = data?.orderRequests[requestId]
    if (!request || !currentUser) {
      throw new Error('Order not found.')
    }

    // The order itself (stock, due, customer history, credit sheet) only exists once approved.
    let orderId: string | undefined
    const outcome = await reviewAtStage({
      section: 'orderRequests',
      id: requestId,
      record: request,
      noun: 'order',
      what: `the ${request.total.toLocaleString()} order for ${request.customerName}`,
      decision,
      customerId: request.customerId,
      post: async (approval) => {
        const orderPosted = (id: string) => ({ ...approval, [`orderRequests/${requestId}/orderId`]: id })
        orderId = await createOrder(
          {
            customerId: request.customerId,
            employeeId: request.employeeId || undefined,
            items: request.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              quantityPrice: item.quantityPrice,
              tierMinQty: item.tierMinQty,
              cashPrice: item.cashPrice,
            })),
            saleType: saleTypeOf(request),
            discount: request.discount,
            paid: request.paid,
            orderDate: request.orderDate,
            deliveryDate: request.deliveryDate,
            courierName: request.courierName,
            paymentDueDate: request.paymentDueDate,
            dueReference: request.dueReference,
            billNumber: request.billNumber,
          },
          { id: request.submittedById, name: request.submittedByName },
          orderPosted
        )
      },
    })
    if (outcome === 'authorized') return

    await writeAuditEntry({
      kind: 'order',
      refId: orderId || requestId,
      decision: outcome,
      party: request.customerName,
      summary: `${request.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}${request.courierName ? ` · ${request.courierName}` : ''}${request.authorizedByName ? ` · Authorized by ${request.authorizedByName}` : ''}`,
      amount: request.total,
      submittedByName: request.submittedByName,
      submittedByRole: request.submittedByRole,
      submittedAt: request.createdAt,
      edits: request.edits,
    })
  }

  /** Posting, editing and submitting a delivery change the order, so they need "Sales — edit", not just access to the page. */
  function requireDeliveryEdit() {
    if (!hasPermissionCheck(data, currentUser, 'sales.edit')) {
      throw new Error('You do not have permission to post or submit deliveries.')
    }
  }

  /** The approved order behind a delivery; orders that never went through approval cannot be delivered here. */
  function approvedOrderFor(orderId: string) {
    const order = data?.orders[orderId]
    const request = toArray(data?.orderRequests).find((item) => item.orderId === orderId && item.status === 'approved')
    if (!order || !request) {
      throw new Error('Only approved orders can be delivered.')
    }
    return { order, request }
  }

  function resolveDeliveryParties(input: DeliveryPostInput, order: OrderRecord) {
    const warehouse = data?.warehouses[input.warehouseId]
    if (!warehouse) {
      throw new Error('Choose the warehouse the goods leave from.')
    }
    // A depot's dealers are delivered from their depot.
    const depotId = data?.customers[order.customerId]?.depotId
    const depot = depotId ? data?.depots[depotId] : null
    if (depot && data?.warehouses[depot.warehouseId] && warehouse.id !== depot.warehouseId) {
      throw new Error(`${order.customerName} is a dealer of ${depot.name} depot, so this order is delivered from ${data.warehouses[depot.warehouseId].name}.`)
    }
    const deliveryMan = data?.employees[input.deliveryManId]
    if (!deliveryMan) {
      throw new Error('Choose the delivery man.')
    }
    return { warehouse, deliveryMan }
  }

  async function postDelivery(orderId: string, input: DeliveryPostInput) {
    if (!currentUser) {
      return
    }
    requireDeliveryEdit()
    const { order } = approvedOrderFor(orderId)
    if (order.delivery) {
      throw new Error('This order has already been posted for delivery.')
    }
    if (order.stockState === 'released' || getOrderStatus(data?.settings, order.status).isCancelled) {
      throw new Error(`${order.billNumber} is cancelled. Move it back to an open status before posting it.`)
    }
    if (pendingCancellationOf(order.id)) {
      throw new Error(`A cancellation of ${order.billNumber} is waiting for approval. Post it once that is decided.`)
    }
    const { warehouse, deliveryMan } = resolveDeliveryParties(input, order)

    const now = new Date().toISOString()
    // The goods leave the chosen warehouse now; refused if it does not have every line.
    const stock =
      order.stockState === 'reserved' && data
        ? planStockMoves(data.products, orderStockMoves(order, 'delivery', now, warehouse.id), { now, warehouses: data.warehouses, by: stockBy() })
        : { updates: {}, movements: {} }
    const delivery: OrderDelivery = {
      status: 'posted',
      warehouseId: warehouse.id,
      warehouseName: warehouse.name,
      deliveryManId: deliveryMan.id,
      deliveryManName: deliveryMan.name,
      courierName: input.courierName.trim(),
      trackingNumber: '',
      vehicle: '',
      deliveryCharge: 0,
      note: '',
      documentUrl: '',
      documentPublicId: '',
      postedById: currentUser.id,
      postedByName: currentUser.name,
      postedAt: now,
      submittedById: '',
      submittedByName: '',
      submittedAt: '',
      updatedAt: now,
    }
    const db = getDatabaseOrThrow()
    await update(ref(db), withStockHistory({
      [`orders/${orderId}/delivery`]: delivery,
      // The whole order leaves together, so every product is shipped.
      ...orderLineUpdates(order, () => 'shipped', now).updates,
      [`orders/${orderId}/courierName`]: delivery.courierName || order.courierName || '',
      ...(order.stockState === 'reserved' ? { ...stock.updates, [`orders/${orderId}/stockState`]: 'delivered' } : {}),
    }, stock.movements))
    await writeActivity(
      'delivery_posted',
      'sales',
      `Posted ${order.billNumber} for ${order.customerName} from ${warehouse.name} with ${deliveryMan.name}${delivery.courierName ? ` via ${delivery.courierName}` : ''}.`
    )
  }

  async function updateDeliveryDetails(orderId: string, input: DeliveryDetailsInput) {
    if (!currentUser) {
      return
    }
    requireDeliveryEdit()
    const { order } = approvedOrderFor(orderId)
    if (!order.delivery) {
      throw new Error('Post this order for delivery first.')
    }
    if (order.delivery.status === 'submitted') {
      throw new Error('A submitted delivery can no longer be changed.')
    }
    if (!(input.deliveryCharge >= 0)) {
      throw new Error('Delivery charge cannot be negative.')
    }
    const { warehouse, deliveryMan } = resolveDeliveryParties(input, order)

    const db = getDatabaseOrThrow()
    const courierName = input.courierName.trim()
    const now = new Date().toISOString()
    // Another warehouse: the goods go back into the old one and leave the new one, which must have every line.
    const previousWarehouseId = order.delivery.warehouseId
    const stock =
      order.stockState === 'delivered' && warehouse.id !== previousWarehouseId && data
        ? planStockMoves(
            data.products,
            [...orderStockMoves(order, 'delivery_reversed', now, previousWarehouseId), ...orderStockMoves(order, 'delivery', now, warehouse.id)],
            { now, warehouses: data.warehouses, by: stockBy() }
          )
        : { updates: {}, movements: {} }
    const field = (name: string) => `orders/${orderId}/${name}`
    await update(ref(db), withStockHistory({
      [field('delivery/warehouseId')]: warehouse.id,
      [field('delivery/warehouseName')]: warehouse.name,
      [field('delivery/deliveryManId')]: deliveryMan.id,
      [field('delivery/deliveryManName')]: deliveryMan.name,
      [field('delivery/courierName')]: courierName,
      [field('delivery/trackingNumber')]: input.trackingNumber.trim(),
      [field('delivery/vehicle')]: input.vehicle.trim(),
      [field('delivery/deliveryCharge')]: input.deliveryCharge,
      [field('delivery/note')]: input.note.trim(),
      [field('delivery/updatedAt')]: now,
      [field('courierName')]: courierName || order.courierName || '',
      ...stock.updates,
    }, stock.movements))
    await writeActivity('delivery_updated', 'sales', `Updated the delivery details of ${order.billNumber} (${order.customerName}).`)
  }

  async function submitDelivery(orderId: string, document: { url: string; publicId: string }) {
    if (!currentUser) {
      return
    }
    requireDeliveryEdit()
    const { order, request } = approvedOrderFor(orderId)
    const delivery = order.delivery
    if (!delivery) {
      throw new Error('Post this order for delivery first.')
    }
    if (delivery.status === 'submitted') {
      throw new Error('This delivery has already been submitted.')
    }
    if (!document.url) {
      throw new Error('Add the delivery document before submitting.')
    }

    const now = new Date().toISOString()
    const db = getDatabaseOrThrow()
    // The document lives on the order, so the dealer's credit sheet shows it next to the bill.
    await update(ref(db, `erp/orders/${orderId}`), {
      'delivery/status': 'submitted',
      'delivery/documentUrl': document.url,
      'delivery/documentPublicId': document.publicId,
      'delivery/submittedById': currentUser.id,
      'delivery/submittedByName': currentUser.name,
      'delivery/submittedAt': now,
      'delivery/updatedAt': now,
      // Products delivered earlier keep their own status and date; the rest are delivered now.
      ...orderLineUpdates(order, (current) => (getOrderStatus(data?.settings, current).isDelivered || getOrderStatus(data?.settings, current).isCancelled ? current : 'completed'), now, '').updates,
    })
    await writeAuditEntry({
      kind: 'delivery',
      refId: orderId,
      decision: 'approved',
      party: order.customerName,
      summary: [
        order.billNumber,
        `from ${delivery.warehouseName}`,
        `by ${delivery.deliveryManName}`,
        delivery.courierName && `via ${delivery.courierName}`,
        delivery.trackingNumber && `tracking ${delivery.trackingNumber}`,
      ]
        .filter(Boolean)
        .join(' · '),
      amount: order.total,
      submittedByName: delivery.postedByName,
      submittedByRole: roleNameOf(delivery.postedById),
      submittedAt: delivery.postedAt || request.reviewedAt || now,
    })
    await writeActivity('delivery_submitted', 'sales', `Submitted the delivery document for ${order.billNumber} (${order.customerName}).`)
  }

  /** Admin edits of a pending deposit, supplier payment or expense; every changed field is kept in its edit history. */
  async function editSubmission(kind: EditableSubmissionKind, id: string, patch: SubmissionPatch) {
    const editor = requireAdminUser('edit submissions')
    const record = data?.[kind][id] as (SubmissionPatch & { status?: string; edits?: SubmissionEdit[]; taType?: string; authorizedAt?: string }) | undefined
    if (!record) {
      throw new Error('Submission not found.')
    }
    if (record.status !== 'pending') {
      throw new Error('Only submissions awaiting approval can be edited.')
    }
    if (patch.amount !== undefined && !(patch.amount > 0)) {
      throw new Error('Amount must be greater than zero.')
    }
    if (patch.amount !== undefined && record.taType === 'actual' && patch.amount !== record.amount) {
      throw new Error('An actual TA amount is the sum of its trips and cannot be edited here.')
    }

    const changes: SubmissionEdit['changes'] = []
    const values: Record<string, string | number> = {}
    ;(Object.keys(patch) as Array<keyof SubmissionPatch>).forEach((field) => {
      const raw = patch[field]
      if (raw === undefined) return
      const next = typeof raw === 'string' ? raw.trim() : raw
      const before = record[field] ?? ''
      const same = field === 'date' ? String(before).slice(0, 10) === String(next).slice(0, 10) : before === next
      if (same) return
      values[field] = next
      changes.push({
        field: SUBMISSION_FIELD_LABELS[field],
        from: field === 'date' ? String(before).slice(0, 10) : String(before),
        to: field === 'date' ? String(next).slice(0, 10) : String(next),
      })
    })
    if (!changes.length) {
      throw new Error('Nothing was changed.')
    }

    const now = new Date().toISOString()
    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/${kind}/${id}`), {
      ...values,
      edits: [...(record.edits ?? []), { byId: editor.id, byName: editor.name, byRole: roleNameOf(editor.id), at: now, changes }],
      ...authorizationReset(record),
      ...(kind === 'expenses' ? {} : { updatedAt: now }),
    })
    await writeActivity('submission_edited', 'finance', `Edited a pending ${SUBMISSION_KIND_LABELS[kind]}: ${changes.map((change) => change.field).join(', ')}.`)
  }

  /** Removing a credit sheet line waits for both approvals; the line stays on the sheet until then. */
  async function deleteCreditLedgerEntry(entryId: string, options: ApplyOptions = {}) {
    if (!data) {
      return
    }

    const entry = data.creditLedgerEntries[entryId]
    if (!entry) {
      throw new Error('Ledger entry not found.')
    }

    if (entry.kind === 'opening') {
      throw new Error('The opening credit is changed from the dealer form.')
    }
    if (entry.kind) {
      throw new Error(`This line belongs to ${entry.billNumber || 'an order'} being cancelled or brought back; it changes only with the order.`)
    }

    if (!options.approved) {
      await requestChange('credit_entry', 'delete', entryId, entry.customerName)
      return
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      ...options.alsoWrite,
      [`creditLedgerEntries/${entryId}`]: null,
      ...ledgerChanged(entry.customerId),
    })
    await syncCustomerDue(entry.customerId)
    await writeActivity('credit_entry_deleted', 'customers', `Removed a credit sheet entry for ${entry.customerName}.`)
  }

  async function saveCourier(input: CourierInput, courierId?: string) {
    if (!data) {
      return
    }

    const customerName = input.customerName.trim()
    if (!customerName) {
      throw new Error('Customer name is required.')
    }

    const courierName = input.courierName.trim()
    if (!courierName) {
      throw new Error('Courier name is required.')
    }

    const db = getDatabaseOrThrow()
    const existingCourier = courierId ? data.couriers[courierId] : null
    const id = existingCourier?.id ?? createId('courier')
    const now = new Date().toISOString()
    const courier = {
      id,
      customerId: input.customerId ?? existingCourier?.customerId ?? '',
      customerName,
      billNumber: input.billNumber?.trim() || existingCourier?.billNumber || `SHP-${Date.now().toString().slice(-8)}`,
      courierName,
      productDescription: input.productDescription.trim(),
      quantity: Math.max(input.quantity ?? 0, 0),
      codAmount: Math.max(input.codAmount ?? 0, 0),
      sentDate: input.sentDate?.trim() || existingCourier?.sentDate || now,
      status: existingCourier?.status ?? 'in-transit',
      createdAt: existingCourier?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(db, 'erp/couriers'), { [id]: courier })
    await writeActivity(
      existingCourier ? 'courier_updated' : 'courier_created',
      'courier',
      existingCourier
        ? `Updated courier shipment for ${courier.customerName}.`
        : `Sent ${courier.productDescription} to ${courier.customerName} via ${courier.courierName}.`
    )
  }

  async function updateCourierStatus(courierId: string, status: CourierRecord['status']) {
    if (!data) {
      return
    }

    const courier = data.couriers[courierId]
    if (!courier) {
      return
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/couriers/${courierId}`), { status, updatedAt: new Date().toISOString() })
    await writeActivity('courier_status_changed', 'courier', `Marked ${courier.customerName}'s shipment as ${status}.`)

    if (status === 'delivered' || status === 'cod-collected') {
      await writeNotification(
        'Courier update',
        `${courier.customerName}'s shipment (${courier.billNumber}) is now ${status.replace('-', ' ')}.`,
        'info',
        ['admin', 'sales_person', 'accountant']
      )
    }
  }

  async function deleteCourier(courierId: string) {
    if (!data) {
      return
    }

    const courier = data.couriers[courierId]
    if (!courier) {
      throw new Error('Courier record not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { [`couriers/${courierId}`]: null })
    await writeActivity('courier_deleted', 'courier', `Deleted courier shipment for ${courier.customerName}.`)
  }

  async function saveDamageProduct(input: DamageProductInput, damageProductId?: string) {
    if (!data) {
      return
    }

    const productName = input.productName.trim()
    if (!productName) {
      throw new Error('Product name is required.')
    }

    const zone = input.zone.trim()
    if (!zone) {
      throw new Error('Zone is required.')
    }

    const db = getDatabaseOrThrow()
    const existing = damageProductId ? data.damageProducts[damageProductId] : null
    const id = existing?.id ?? createId('dmg')
    const now = new Date().toISOString()
    const product = input.productId ? data.products[input.productId] : null
    const supplier = input.supplierId ? data.suppliers[input.supplierId] : null
    const damageProduct = {
      id,
      productId: product?.id ?? '',
      productName,
      supplierId: supplier?.id ?? '',
      supplierName: supplier?.name ?? '',
      serialNumber: input.serialNumber?.trim() ?? '',
      quantity: Math.max(input.quantity ?? 0, 0),
      zone,
      reportedDate: input.reportedDate?.trim() || existing?.reportedDate || now,
      sentDate: existing?.sentDate ?? '',
      receivedDate: existing?.receivedDate ?? '',
      reason: input.reason?.trim() || existing?.reason || '',
      notes: input.notes?.trim() || existing?.notes || '',
      status: existing?.status ?? 'pending',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(db, 'erp/damageProducts'), { [id]: damageProduct })
    await writeActivity(
      existing ? 'damage_product_updated' : 'damage_product_reported',
      'damage_products',
      existing
        ? `Updated damage report for ${damageProduct.productName}.`
        : `Reported damage for ${damageProduct.quantity} x ${damageProduct.productName} in ${damageProduct.zone} zone.`
    )
    return id
  }

  async function updateDamageProductStatus(damageProductId: string, status: DamageProductRecord['status']) {
    if (!data) {
      return
    }

    const damageProduct = data.damageProducts[damageProductId]
    if (!damageProduct) {
      return
    }

    const now = new Date().toISOString()
    const dateFields: Partial<DamageProductRecord> = {}
    if (status === 'sent-to-office' && !damageProduct.sentDate) {
      dateFields.sentDate = now
    }
    if (status === 'received' && !damageProduct.receivedDate) {
      dateFields.receivedDate = now
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/damageProducts/${damageProductId}`), { status, updatedAt: now, ...dateFields })
    await writeActivity(
      'damage_product_status_changed',
      'damage_products',
      `Marked ${damageProduct.productName} (${damageProduct.zone}) as ${status.replace(/-/g, ' ')}.`
    )

    if (status === 'sent-to-office') {
      await writeNotification(
        'Damage product update',
        `${damageProduct.quantity} x ${damageProduct.productName} from ${damageProduct.zone} zone is on the way to the main office.`,
        'info',
        ['admin', 'store_manager']
      )
    }
  }

  async function deleteDamageProduct(damageProductId: string) {
    if (!data) {
      return
    }

    const damageProduct = data.damageProducts[damageProductId]
    if (!damageProduct) {
      throw new Error('Damage product record not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { [`damageProducts/${damageProductId}`]: null })
    await writeActivity('damage_product_deleted', 'damage_products', `Deleted damage report for ${damageProduct.productName}.`)
  }

  async function saveLead(input: LeadInput, leadId?: string) {
    if (!data) {
      return
    }

    const shopName = input.shopName.trim()
    if (!shopName) {
      throw new Error('Shop name is required.')
    }

    const phone = input.phone.trim()
    if (!phone) {
      throw new Error('Phone number is required.')
    }

    const whatsapp = input.whatsapp?.trim() ?? ''
    const uniqueNumbers = (values: string[] | undefined, exclude: string) => {
      const seen = new Set([exclude])
      return (values ?? [])
        .map((value) => value.trim())
        .filter((value) => {
          if (!value || seen.has(value)) return false
          seen.add(value)
          return true
        })
    }
    const extraPhones = uniqueNumbers(input.extraPhones, phone)
    const extraWhatsapps = uniqueNumbers(input.extraWhatsapps, whatsapp)

    const db = getDatabaseOrThrow()
    const existing = leadId ? data.leads[leadId] : null
    const id = existing?.id ?? createId('lead')
    const now = new Date().toISOString()
    // An approver's own leads are active at once. Anyone else's new lead, or their change to a
    // lead, goes to an approver first and is not active until it is approved.
    const canApprove = hasPermissionCheck(data, currentUser, 'leads.approve')
    const status: LeadApprovalStatus = canApprove ? 'approved' : 'pending'
    const lead: LeadRecord = {
      id,
      shopName,
      ownerName: input.ownerName.trim(),
      businessType: input.businessType,
      address: input.address.trim(),
      phone,
      whatsapp,
      extraPhones,
      extraWhatsapps,
      bannerPhotoUrl: input.bannerPhotoUrl ?? '',
      bannerPhotoPublicId: input.bannerPhotoPublicId ?? '',
      visitingCardUrl: input.visitingCardUrl ?? '',
      visitingCardPublicId: input.visitingCardPublicId ?? '',
      reputation: input.reputation?.trim() ?? '',
      potential: input.potential,
      notes: input.notes?.trim() ?? '',
      zoneId: input.zoneId ?? '',
      area: input.area?.trim() ?? '',
      status,
      reviewedById: canApprove ? currentUser?.id ?? '' : '',
      reviewedByName: canApprove ? currentUser?.name ?? '' : '',
      reviewedAt: canApprove ? now : '',
      rejectionReason: '',
      createdById: existing?.createdById ?? currentUser?.id ?? '',
      createdByName: existing?.createdByName ?? currentUser?.name ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(db, 'erp/leads'), { [id]: lead })
    await writeActivity(
      existing ? 'lead_updated' : status === 'pending' ? 'lead_submitted' : 'lead_created',
      'leads',
      existing
        ? status === 'pending'
          ? `Updated lead ${lead.shopName} and sent it for approval.`
          : `Updated lead ${lead.shopName}.`
        : status === 'pending'
          ? `Submitted lead ${lead.shopName} (${lead.potential} potential) for approval.`
          : `Added lead ${lead.shopName} (${lead.potential} potential).`
    )

    if (status === 'pending') {
      const approverRoles = Object.values(data.roles ?? {})
        .filter((role) => role.id === 'admin' || role.permissions?.includes('leads.approve'))
        .map((role) => role.id)
      await writeNotification(
        'Lead awaiting approval',
        `${currentUser?.name ?? 'A user'} ${existing ? 'updated' : 'submitted'} the lead ${lead.shopName}. Approve it to make it active.`,
        'warning',
        approverRoles
      )
    }
  }

  async function reviewLead(leadId: string, decision: 'approve' | 'reject', reason?: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before reviewing leads.')
    }

    if (!hasPermissionCheck(data, currentUser, 'leads.approve')) {
      throw new Error('You do not have permission to approve leads.')
    }

    const lead = data.leads[leadId]
    if (!lead) {
      throw new Error('Lead not found.')
    }

    const rejectionReason = reason?.trim() ?? ''
    if (decision === 'reject' && !rejectionReason) {
      throw new Error('Write why the lead is rejected.')
    }

    const now = new Date().toISOString()
    const next: LeadRecord = {
      ...lead,
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewedById: currentUser.id,
      reviewedByName: currentUser.name,
      reviewedAt: now,
      rejectionReason: decision === 'reject' ? rejectionReason : '',
      updatedAt: now,
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/leads'), { [leadId]: next })
    await writeActivity(
      decision === 'approve' ? 'lead_approved' : 'lead_rejected',
      'leads',
      decision === 'approve' ? `Approved lead ${lead.shopName}.` : `Rejected lead ${lead.shopName}: ${rejectionReason}`
    )
    if (lead.createdById && lead.createdById !== currentUser.id) {
      await writeNotification(
        decision === 'approve' ? 'Lead approved' : 'Lead rejected',
        decision === 'approve'
          ? `${currentUser.name} approved your lead ${lead.shopName}. It is now active.`
          : `${currentUser.name} rejected your lead ${lead.shopName}: ${rejectionReason}`,
        decision === 'approve' ? 'info' : 'warning',
        undefined,
        [lead.createdById]
      )
    }
  }

  async function deleteLead(leadId: string) {
    if (!data) {
      return
    }

    const lead = data.leads[leadId]
    if (!lead) {
      throw new Error('Lead not found.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { [`leads/${leadId}`]: null })
    await writeActivity('lead_deleted', 'leads', `Deleted lead ${lead.shopName}.`)
  }

  async function saveEmployee(input: EmployeeInput, employeeId?: string, options?: { submitForApproval?: boolean }) {
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }

    const name = input.name.trim()
    if (!name) {
      throw new Error('Employee name is required.')
    }

    const phone = input.phone.trim()
    if (!phone) {
      throw new Error('Employee phone number is required.')
    }

    const designation = input.designation.trim()
    if (!designation) {
      throw new Error('Designation is required.')
    }

    if (!input.joiningDate) {
      throw new Error('Joining date is required.')
    }

    const db = getDatabaseOrThrow()
    const existingEmployee = employeeId ? data.employees[employeeId] : null
    const id = existingEmployee?.id ?? createId('employee')
    const now = new Date().toISOString()
    const isAdmin = currentUser?.roleId === 'admin'
    // Only an admin sets pay. Anyone else submits the joining form and it waits for approval;
    // an admin's own new entry is approved as it is saved.
    const approvalStatus =
      existingEmployee?.approvalStatus ?? (isAdmin && !options?.submitForApproval ? 'approved' : 'pending')
    // A pending form gets its pay when an admin approves it.
    const canSetPay = isAdmin && approvalStatus === 'approved'
    const compensationType = input.compensationType ?? existingEmployee?.compensationType ?? 'salary'
    const salaryBased = compensationType === 'salary'
    const pay = (value: number | undefined, current: number | undefined) =>
      canSetPay ? Math.max(value ?? current ?? 0, 0) : current ?? 0
    const salaryPay = (value: number | undefined, current: number | undefined) => (salaryBased ? pay(value, current) : 0)

    const userId = input.userId !== undefined ? input.userId.trim() : existingEmployee?.userId ?? ''
    const linkedElsewhere = userId
      ? Object.values(data.employees).find((other) => other.id !== id && other.userId === userId)
      : null
    if (linkedElsewhere) {
      throw new Error(`That login is already linked to ${linkedElsewhere.name}.`)
    }

    const employee: EmployeeRecord = {
      id,
      employeeCode:
        existingEmployee?.employeeCode ||
        (approvalStatus === 'approved' ? nextEmployeeCode(Object.values(data.employees)) : ''),
      joiningLetterIssuedAt: existingEmployee?.joiningLetterIssuedAt ?? '',
      name,
      address: input.address?.trim() ?? existingEmployee?.address ?? '',
      phone,
      designation,
      joiningDate: input.joiningDate,
      zoneId: input.zoneId ?? existingEmployee?.zoneId ?? '',
      area: input.area?.trim() ?? existingEmployee?.area ?? '',
      fatherName: input.fatherName?.trim() ?? existingEmployee?.fatherName ?? '',
      motherName: input.motherName?.trim() ?? existingEmployee?.motherName ?? '',
      dateOfBirth: input.dateOfBirth ?? existingEmployee?.dateOfBirth ?? '',
      nid: input.nid?.trim() ?? existingEmployee?.nid ?? '',
      experience: input.experience?.trim() ?? existingEmployee?.experience ?? '',
      compensationType,
      approvalStatus,
      submittedBy: existingEmployee?.submittedBy || currentUser?.id || '',
      approvedBy: existingEmployee?.approvedBy || (approvalStatus === 'approved' && isAdmin ? currentUser?.id ?? '' : ''),
      approvedAt: existingEmployee?.approvedAt || (approvalStatus === 'approved' ? now : ''),
      probationMonths: Math.max(
        input.probationMonths ?? existingEmployee?.probationMonths ?? DEFAULT_PROBATION_MONTHS,
        0
      ),
      employmentStatus: input.employmentStatus ?? existingEmployee?.employmentStatus ?? 'active',
      baseSalary: salaryPay(input.baseSalary, existingEmployee?.baseSalary),
      taDa: salaryPay(input.taDa, existingEmployee?.taDa),
      // DA follows attendance, so commission-based staff can earn it too.
      daPerDay: pay(input.daPerDay, existingEmployee?.daPerDay),
      houseRent: salaryPay(input.houseRent, existingEmployee?.houseRent),
      mobileBill: salaryPay(input.mobileBill, existingEmployee?.mobileBill),
      monthlyUnitTarget: Math.max(
        input.monthlyUnitTarget ?? existingEmployee?.monthlyUnitTarget ?? DEFAULT_MONTHLY_UNIT_TARGET,
        0
      ),
      monthlyAmountTarget: Math.max(
        input.monthlyAmountTarget ?? existingEmployee?.monthlyAmountTarget ?? DEFAULT_MONTHLY_AMOUNT_TARGET,
        0
      ),
      commissionPerUnit: canSetPay
        ? Math.max(input.commissionPerUnit ?? existingEmployee?.commissionPerUnit ?? DEFAULT_COMMISSION_PER_UNIT, 0)
        : existingEmployee?.commissionPerUnit ?? 0,
      userId,
      notes: input.notes?.trim() ?? existingEmployee?.notes ?? '',
      createdAt: existingEmployee?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(db, 'erp/employees'), { [id]: employee })
    await writeActivity(
      existingEmployee ? 'employee_updated' : approvalStatus === 'pending' ? 'employee_submitted' : 'employee_created',
      'employees',
      existingEmployee
        ? `Updated ${employee.name}'s employee profile.`
        : approvalStatus === 'pending'
          ? `Submitted a joining form for ${employee.name} (${employee.designation}) for approval.`
          : `Added employee ${employee.name} (${employee.designation}).`
    )

    if (!existingEmployee) {
      await writeNotification(
        approvalStatus === 'pending' ? 'Joining form awaiting approval' : 'New employee added',
        approvalStatus === 'pending'
          ? `${currentUser?.name ?? 'A user'} submitted ${employee.name}'s joining form as ${employee.designation}. Set the pay and approve it.`
          : `${employee.name} joined as ${employee.designation}. Probation ends after ${employee.probationMonths} month(s).`,
        approvalStatus === 'pending' ? 'warning' : 'info',
        ['admin']
      )
    }

    return id
  }

  /** An admin sets the pay on a pending joining form and approves it, or rejects it. */
  async function reviewEmployee(employeeId: string, decision: 'approve' | 'reject', input?: EmployeeApprovalInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in before reviewing joining forms.')
    }

    if (currentUser.roleId !== 'admin') {
      throw new Error('Only an admin can approve or reject joining forms.')
    }

    const employee = data.employees[employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    const now = new Date().toISOString()
    let next: EmployeeRecord

    if (decision === 'reject') {
      next = { ...employee, approvalStatus: 'rejected', approvedBy: currentUser.id, approvedAt: now, updatedAt: now }
    } else {
      if (!input) {
        throw new Error('Set the pay before approving.')
      }

      const salaryBased = input.compensationType === 'salary'
      const amount = (value?: number) => (salaryBased ? Math.max(value ?? 0, 0) : 0)
      const commissionPerUnit = Math.max(input.commissionPerUnit ?? 0, 0)

      if (salaryBased && amount(input.baseSalary) <= 0) {
        throw new Error('Enter a salary greater than zero for a salary-based employee.')
      }

      if (!salaryBased && commissionPerUnit <= 0) {
        throw new Error('Enter the commission for a commission-based employee.')
      }

      next = {
        ...employee,
        employeeCode: employee.employeeCode || nextEmployeeCode(Object.values(data.employees)),
        joiningLetterIssuedAt: employee.joiningLetterIssuedAt || now,
        compensationType: input.compensationType,
        baseSalary: amount(input.baseSalary),
        taDa: amount(input.taDa),
        daPerDay: Math.max(input.daPerDay ?? 0, 0),
        houseRent: amount(input.houseRent),
        mobileBill: amount(input.mobileBill),
        commissionPerUnit,
        monthlyUnitTarget: Math.max(input.monthlyUnitTarget ?? employee.monthlyUnitTarget, 0),
        monthlyAmountTarget: Math.max(input.monthlyAmountTarget ?? employee.monthlyAmountTarget, 0),
        notes: input.notes?.trim() ?? employee.notes,
        approvalStatus: 'approved',
        approvedBy: currentUser.id,
        approvedAt: now,
        updatedAt: now,
      }
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/employees'), { [employeeId]: next })
    await writeActivity(
      decision === 'approve' ? 'employee_approved' : 'employee_rejected',
      'employees',
      decision === 'approve'
        ? `Approved ${employee.name}'s joining form as ${next.employeeCode} and issued the joining letter.`
        : `Rejected ${employee.name}'s joining form.`
    )
    const submitter = data.users[employee.submittedBy]
    await writeAuditEntry({
      kind: 'employee',
      refId: employeeId,
      decision: decision === 'approve' ? 'approved' : 'rejected',
      party: employee.name,
      summary: [
        next.employeeCode,
        employee.designation,
        decision === 'approve'
          ? next.compensationType === 'salary'
            ? `Salary ${next.baseSalary.toLocaleString()} + allowances ${(next.taDa + next.houseRent + next.mobileBill).toLocaleString()}`
            : `Commission ${next.commissionPerUnit.toLocaleString()} per unit`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
      amount: decision === 'approve' ? next.baseSalary + next.taDa + next.houseRent + next.mobileBill : 0,
      submittedByName: submitter?.name ?? employee.submittedBy ?? '',
      submittedByRole: submitter ? roleNameOf(submitter.id) : '',
      submittedAt: employee.createdAt,
    })

    return next
  }

  async function issueJoiningLetter(employeeId: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }

    const employee = data.employees[employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    if (employee.approvalStatus !== 'approved') {
      throw new Error('The joining letter is issued once the joining form is approved.')
    }

    if (employee.employeeCode && employee.joiningLetterIssuedAt) {
      return employee
    }

    const next: EmployeeRecord = {
      ...employee,
      employeeCode: employee.employeeCode || nextEmployeeCode(Object.values(data.employees)),
      joiningLetterIssuedAt: employee.joiningLetterIssuedAt || new Date().toISOString(),
    }
    const db = getDatabaseOrThrow()
    await update(ref(db, `erp/employees/${employeeId}`), {
      employeeCode: next.employeeCode,
      joiningLetterIssuedAt: next.joiningLetterIssuedAt,
    })
    await writeActivity('joining_letter_issued', 'employees', `Issued ${employee.name}'s joining letter (${next.employeeCode}).`)
    return next
  }

  async function deleteEmployee(employeeId: string) {
    if (!data) {
      return
    }

    const employee = data.employees[employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    const hasTargets = Object.values(data.salesTargets).some((target) => target.employeeId === employeeId)
    const hasSalaries = Object.values(data.salaries).some((salary) => salary.employeeId === employeeId)
    if (hasTargets || hasSalaries) {
      throw new Error('Employees with sales or salary history cannot be deleted.')
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), { [`employees/${employeeId}`]: null })
    await writeActivity('employee_deleted', 'employees', `Removed employee ${employee.name}.`)
  }

  /**
   * The month's salary record rebuilt from the live figures, with `changes` laid over the loaded
   * data (`null` removes a record) and `payment` added to its payments.
   */
  function salarySnapshot(
    employee: EmployeeRecord,
    month: string,
    changes: {
      salesTargets?: Record<string, SalesTargetRecord>
      employeeAdvances?: Record<string, EmployeeAdvanceRecord | null>
      commissionAuthorizations?: Record<string, CommissionAuthorizationRecord>
    } = {},
    payment?: SalaryPaymentEntry
  ): SalaryRecord {
    const source = data!
    const withChanges = <T,>(records: Record<string, T>, overrides: Record<string, T | null> = {}) =>
      Object.fromEntries(
        Object.entries({ ...records, ...overrides }).filter((entry): entry is [string, T] => entry[1] !== null)
      )
    const pay = computeMonthlyPay(
      {
        salesTargets: withChanges(source.salesTargets, changes.salesTargets),
        salaries: source.salaries,
        employeeAdvances: withChanges(source.employeeAdvances, changes.employeeAdvances),
        commissionAuthorizations: withChanges(source.commissionAuthorizations, changes.commissionAuthorizations),
      },
      employee,
      month
    )
    const existing = pay.salary
    const now = new Date().toISOString()
    const paidAmount = (existing?.paidAmount ?? 0) + (payment?.amount ?? 0)
    const dueAmount = Math.max(pay.netPayable - paidAmount, 0)

    return {
      id: existing?.id ?? createId('salary'),
      employeeId: employee.id,
      employeeName: employee.name,
      month,
      baseSalary: employee.baseSalary,
      commissionPerUnit: employee.commissionPerUnit,
      unitsSold: pay.unitsSold,
      commissionAmount: pay.commissionAmount,
      commissionEarned: pay.commissionEarned,
      amountCollected: pay.amountCollected,
      achievementPercent: pay.achievementPercent,
      holdStatus: pay.holdStatus,
      ownerAuthorized: pay.ownerAuthorized,
      advanceAmount: pay.advanceAmount,
      grossPayable: pay.grossPayable,
      paidAmount,
      dueAmount,
      paymentStatus: dueAmount <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid',
      payments: payment ? [...(existing?.payments ?? []), payment] : existing?.payments ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
  }

  /** Adds to the month's sales and collection totals, then re-syncs that month's salary record. */
  async function recordSale(input: RecordSaleInput) {
    if (!data || !currentUser) {
      return
    }

    const employee = data.employees[input.employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    if (employee.approvalStatus !== 'approved') {
      throw new Error(`${employee.name}'s joining form has not been approved yet.`)
    }

    const units = Math.max(input.units ?? 0, 0)
    const amount = Math.max(input.amount ?? 0, 0)
    const collected = Math.max(input.collected ?? 0, 0)
    if (units <= 0 && amount <= 0 && collected <= 0) {
      throw new Error('Enter units sold, a sales amount, or the credit money collected.')
    }

    const db = getDatabaseOrThrow()
    const month = input.month?.trim() || currentMonthKey()
    const existingTarget = Object.values(data.salesTargets).find(
      (target) => target.employeeId === input.employeeId && target.month === month
    )
    const now = new Date().toISOString()

    const target: SalesTargetRecord = {
      id: existingTarget?.id ?? createId('target'),
      employeeId: employee.id,
      employeeName: employee.name,
      month,
      unitTarget: existingTarget?.unitTarget ?? employee.monthlyUnitTarget,
      amountTarget: existingTarget?.amountTarget ?? employee.monthlyAmountTarget,
      commissionPerUnit: existingTarget?.commissionPerUnit ?? employee.commissionPerUnit,
      unitsSold: Math.max(existingTarget?.unitsSold ?? 0, 0) + units,
      amountSold: Math.max(existingTarget?.amountSold ?? 0, 0) + amount,
      amountCollected: Math.max(existingTarget?.amountCollected ?? 0, 0) + collected,
      createdAt: existingTarget?.createdAt ?? now,
      updatedAt: now,
    }

    const previousAchievement = existingTarget ? getTargetAchievement(existingTarget).achievementPercent : 0
    const nextAchievement = getTargetAchievement(target)
    const salary = salarySnapshot(employee, month, { salesTargets: { [target.id]: target } })

    await update(ref(db, 'erp'), {
      [`salesTargets/${target.id}`]: target,
      [`salaries/${salary.id}`]: salary,
    })

    await writeActivity(
      'sale_recorded',
      'sales_target',
      `Recorded ${units} unit(s) / ${amount} BDT sales and ${collected} BDT collected for ${employee.name} (${month}).`
    )

    if (nextAchievement.achievementPercent >= 80 && previousAchievement < 80) {
      await writeNotification(
        'Target achieved',
        `${employee.name} crossed 80% of the ${month} target — commission is now payable.`,
        'info',
        ['admin', 'accountant']
      )
    }
  }

  /** Adds a payment to the month's salary record, creating it from the live figures on the first payment. */
  async function saveSalaryPayment(input: SalaryPaymentInput) {
    if (!data || !currentUser) {
      return
    }

    const employee = data.employees[input.employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    if (input.amount <= 0) {
      throw new Error('Payment amount must be greater than zero.')
    }

    const db = getDatabaseOrThrow()
    const month = input.month.trim() || currentMonthKey()
    const now = new Date().toISOString()

    const kind = input.kind ?? 'salary'
    const pay = computeMonthlyPay(data, employee, month)
    const due = kind === 'commission' ? pay.commissionDue : pay.salaryDue
    if (input.amount > due) {
      throw new Error(`Only ${due.toLocaleString()} BDT of ${employee.name}'s ${kind} for ${month} is left to pay.`)
    }
    // Commission is paid on the 16th–20th of the next month; only an admin can pay it at another time.
    if (kind === 'commission' && !inCommissionWindow(month, dayKey()) && !userRoleIds(currentUser).includes('admin')) {
      throw new Error(`Commission for ${month} is paid from ${pay.schedule.commissionFrom} to ${pay.schedule.commissionTo}. Ask an admin to pay it at another time.`)
    }

    const paymentEntry: SalaryPaymentEntry = {
      id: createId('salary_payment'),
      kind,
      amount: input.amount,
      method: input.method?.trim() || 'cash',
      note: input.note?.trim() ?? '',
      paidBy: currentUser.name,
      paidAt: now,
    }
    const salary = salarySnapshot(employee, month, {}, paymentEntry)

    await update(ref(db, 'erp'), { [`salaries/${salary.id}`]: salary })
    await writeActivity('salary_paid', 'salary', `Paid ${input.amount} BDT ${kind} to ${employee.name} for ${month}.`)
    await writeNotification(
      'Salary payment recorded',
      `${employee.name} was paid ${input.amount} BDT for ${month} by ${currentUser?.name ?? 'Admin'}.`,
      'info',
      ['admin', 'accountant']
    )
  }

  /** Records money an employee took before the month was over; it comes off that month's pay. */
  async function saveEmployeeAdvance(input: EmployeeAdvanceInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }

    if (!currentPermissions.includes('salary.edit')) {
      throw new Error('You do not have permission to record advances.')
    }

    const employee = data.employees[input.employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    if (employee.approvalStatus !== 'approved') {
      throw new Error(`${employee.name}'s joining form has not been approved yet.`)
    }

    const amount = Number(input.amount)
    if (!(amount > 0)) {
      throw new Error('Advance amount must be greater than zero.')
    }

    if (!input.date) {
      throw new Error('Enter the date the advance was given.')
    }

    const now = new Date().toISOString()
    const advance: EmployeeAdvanceRecord = {
      id: createId('advance'),
      employeeId: employee.id,
      employeeName: employee.name,
      month: input.date.slice(0, 7),
      date: input.date,
      amount,
      method: input.method?.trim() || 'cash',
      note: input.note?.trim() ?? '',
      givenById: currentUser.id,
      givenByName: currentUser.name,
      createdAt: now,
    }
    const salary = salarySnapshot(employee, advance.month, { employeeAdvances: { [advance.id]: advance } })

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), {
      [`employeeAdvances/${advance.id}`]: advance,
      [`salaries/${salary.id}`]: salary,
    })
    await writeActivity('advance_given', 'salary', `Gave ${employee.name} an advance of ${amount} BDT (${advance.month}).`)
  }

  async function deleteEmployeeAdvance(advanceId: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }

    if (!currentPermissions.includes('salary.edit')) {
      throw new Error('You do not have permission to remove advances.')
    }

    const advance = data.employeeAdvances[advanceId]
    if (!advance) {
      throw new Error('Advance not found.')
    }

    const employee = data.employees[advance.employeeId]
    const updates: Record<string, unknown> = { [`employeeAdvances/${advanceId}`]: null }
    if (employee) {
      const salary = salarySnapshot(employee, advance.month, { employeeAdvances: { [advanceId]: null } })
      updates[`salaries/${salary.id}`] = salary
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), updates)
    await writeActivity('advance_removed', 'salary', `Removed ${advance.employeeName}'s ${advance.amount} BDT advance (${advance.month}).`)
  }

  async function saveBatteryReport(input: BatteryReportInput, reportId?: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }
    if (!currentPermissions.includes(reportId ? 'customers.edit' : 'customers.create')) {
      throw new Error('You do not have permission to write battery reports.')
    }

    const existing = reportId ? data.batteryReports[reportId] : undefined
    if (reportId && !existing) {
      throw new Error('Battery report not found.')
    }
    const source = input.source === 'company' ? 'company' : 'dealer'
    const customer = input.customerId ? data.customers[input.customerId] : undefined
    if (source === 'dealer' && !customer) {
      throw new Error('Select the dealer the battery came from.')
    }
    if (input.customerId && !customer) {
      throw new Error('Dealer not found.')
    }
    const supplier = source === 'company' && input.supplierId ? data.suppliers[input.supplierId] : undefined
    if (source === 'company' && !supplier) {
      throw new Error('Select the company the battery came from.')
    }
    const supplierReturn = source === 'company' && input.supplierReturnId ? data.supplierReturns?.[input.supplierReturnId] : undefined
    if (source === 'company' && input.supplierReturnId && (!supplierReturn || supplierReturn.supplierId !== supplier?.id)) {
      throw new Error('That return entry does not belong to the selected company.')
    }
    const product = data.products[input.productId]
    if (!product) {
      throw new Error('Select the battery model.')
    }
    if (!input.checkDate) {
      throw new Error('Enter the date of the check.')
    }

    const number = (value: number) => (Number.isFinite(Number(value)) ? Math.max(Number(value), 0) : 0)
    const now = new Date().toISOString()
    const highest = Object.values(data.batteryReports).reduce((max, report) => {
      const match = report.reportNo?.match(/(\d+)$/)
      return match ? Math.max(max, Number(match[1])) : max
    }, 0)
    const id = existing?.id ?? createId('battery_report')
    const report: BatteryReportRecord = {
      id,
      reportNo: existing?.reportNo ?? `BCR-${String(highest + 1).padStart(4, '0')}`,
      checkDate: input.checkDate,
      source,
      ...(supplier ? { supplierId: supplier.id, supplierName: supplier.company || supplier.name } : {}),
      ...(supplierReturn ? { supplierReturnId: supplierReturn.id } : {}),
      customerId: customer?.id ?? '',
      customerName: customer?.name ?? '',
      endCustomerName: input.endCustomerName.trim(),
      endCustomerPhone: input.endCustomerPhone.trim(),
      productId: product.id,
      productName: product.name,
      serialNumber: input.serialNumber.trim(),
      saleDate: input.saleDate,
      warrantyMonths: product.warrantyMonths ?? 0,
      ...(input.complaintId ? { complaintId: input.complaintId } : {}),
      ...(input.replacementId ? { replacementId: input.replacementId } : {}),
      ratedVoltage: number(input.ratedVoltage),
      ratedCapacityAh: number(input.ratedCapacityAh),
      openCircuitVoltage: number(input.openCircuitVoltage),
      loadVoltage: number(input.loadVoltage),
      measuredCca: number(input.measuredCca),
      ratedCca: number(input.ratedCca),
      internalResistance: number(input.internalResistance),
      specificGravity: input.specificGravity.trim(),
      afterChargeVoltage: number(input.afterChargeVoltage),
      condition: input.condition.length ? Array.from(new Set(input.condition)) : ['good'],
      fault: input.fault,
      verdict: input.verdict,
      remarks: input.remarks.trim(),
      checkedById: existing?.checkedById ?? currentUser.id,
      checkedByName: existing?.checkedByName ?? currentUser.name,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    await update(ref(getDatabaseOrThrow(), 'erp/batteryReports'), { [id]: report })
    await writeActivity(
      existing ? 'battery_report_updated' : 'battery_report_created',
      'support',
      `${existing ? 'Updated' : 'Wrote'} battery check report ${report.reportNo} for ${product.name} (${supplier ? `from ${report.supplierName}` : customer?.name ?? ''}).`
    )
    return id
  }

  async function deleteBatteryReport(reportId: string) {
    requireAdminUser('delete battery reports')
    const report = data?.batteryReports[reportId]
    if (!report) {
      throw new Error('Battery report not found.')
    }
    await update(ref(getDatabaseOrThrow(), 'erp/batteryReports'), { [reportId]: null })
    await writeActivity('battery_report_deleted', 'support', `Deleted battery check report ${report.reportNo}.`)
  }

  async function saveBusiness(input: BusinessInput, businessId?: string) {
    requireAdminUser('set up sub businesses')
    if (!data) {
      throw new Error('ERP data not loaded yet.')
    }
    const name = input.name.trim()
    if (!name) {
      throw new Error('Enter the business name.')
    }
    const existing = businessId ? data.businesses[businessId] : undefined
    const duplicate = Object.values(data.businesses).find((item) => item.id !== existing?.id && item.name.trim().toLowerCase() === name.toLowerCase())
    if (duplicate) {
      throw new Error(`A business named ${duplicate.name} already exists.`)
    }

    const now = new Date().toISOString()
    const id = existing?.id ?? createId('business')
    const business: BusinessRecord = {
      id,
      name,
      description: input.description?.trim() ?? existing?.description ?? '',
      openingCash: Math.max(Number(input.openingCash ?? existing?.openingCash ?? 0) || 0, 0),
      openingStockValue: Math.max(Number(input.openingStockValue ?? existing?.openingStockValue ?? 0) || 0, 0),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/businesses'), { [id]: business })
    await writeActivity(existing ? 'business_updated' : 'business_created', 'finance', `${existing ? 'Updated' : 'Started'} sub business ${name}.`)
    return id
  }

  async function deleteBusiness(businessId: string) {
    requireAdminUser('remove sub businesses')
    const business = data?.businesses[businessId]
    if (!data || !business) {
      throw new Error('Business not found.')
    }
    if (Object.values(data.businessEntries).some((entry) => entry.businessId === businessId)) {
      throw new Error(`${business.name} has entries in its books and cannot be removed.`)
    }
    await update(ref(getDatabaseOrThrow(), 'erp/businesses'), { [businessId]: null })
    await writeActivity('business_deleted', 'finance', `Removed sub business ${business.name}.`)
  }

  function businessEntryAudit(entry: BusinessEntryRecord, decision: 'approved' | 'rejected') {
    return writeAuditEntry({
      kind: 'business',
      refId: entry.id,
      decision,
      party: entry.businessName,
      summary: [BUSINESS_ENTRY_LABELS[entry.kind], entry.party, entry.particulars].filter(Boolean).join(' · '),
      amount: entry.amount,
      submittedByName: entry.submittedByName,
      submittedByRole: roleNameOf(entry.submittedById),
      submittedAt: entry.createdAt,
    })
  }

  async function submitBusinessEntry(input: BusinessEntryInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }
    if (!currentPermissions.includes('finance.view')) {
      throw new Error('You do not have permission to add sub business entries.')
    }
    const business = data.businesses[input.businessId]
    if (!business) {
      throw new Error('Select the business.')
    }
    if (!input.date) {
      throw new Error('Enter the date.')
    }
    const particulars = input.particulars.trim()
    if (!particulars) {
      throw new Error('Describe the entry.')
    }

    const amount = Number(input.amount) || 0
    const stockValue = Math.max(Number(input.stockValue) || 0, 0)
    if (input.kind === 'stock_adjustment') {
      if (amount === 0) throw new Error('Enter the change in stock value.')
    } else if (input.kind === 'stock_purchase' || input.kind === 'sale') {
      if (amount < 0) throw new Error('Amount cannot be negative.')
      if (amount === 0 && stockValue === 0) throw new Error('Enter the amount and the stock value.')
    } else if (!(amount > 0)) {
      throw new Error('Amount must be greater than zero.')
    }

    const isAdmin = userRoleIds(currentUser).includes('admin')
    const now = new Date().toISOString()
    const entry: BusinessEntryRecord = {
      id: createId('business_entry'),
      businessId: business.id,
      businessName: business.name,
      kind: input.kind,
      date: input.date,
      amount,
      stockValue: input.kind === 'stock_purchase' || input.kind === 'sale' ? stockValue : 0,
      party: input.party?.trim() ?? '',
      particulars,
      status: isAdmin ? 'approved' : 'pending',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      ...(isAdmin ? { reviewedById: currentUser.id, reviewedByName: currentUser.name, reviewedAt: now } : {}),
      createdAt: now,
      updatedAt: now,
    }

    await update(ref(getDatabaseOrThrow(), 'erp/businessEntries'), { [entry.id]: entry })
    await writeActivity('business_entry_submitted', 'finance', `${BUSINESS_ENTRY_LABELS[entry.kind]} of ${amount} for ${business.name}: ${particulars}.`)
    if (isAdmin) {
      await businessEntryAudit(entry, 'approved')
    } else {
      await writeNotification('Sub business entry awaiting approval', `${currentUser.name} added a ${BUSINESS_ENTRY_LABELS[entry.kind].toLowerCase()} to ${business.name}.`, 'info', ['admin'])
    }
  }

  async function reviewBusinessEntry(entryId: string, decision: 'approve' | 'reject') {
    const reviewer = requireAdminUser('approve sub business entries')
    const entry = data?.businessEntries[entryId]
    if (!entry) {
      throw new Error('Entry not found.')
    }
    if (entry.status !== 'pending') {
      throw new Error('This entry has already been reviewed.')
    }
    const now = new Date().toISOString()
    const next: BusinessEntryRecord = {
      ...entry,
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewedById: reviewer.id,
      reviewedByName: reviewer.name,
      reviewedAt: now,
      updatedAt: now,
    }
    await update(ref(getDatabaseOrThrow(), 'erp/businessEntries'), { [entryId]: next })
    await businessEntryAudit(next, decision === 'approve' ? 'approved' : 'rejected')
  }

  async function deleteBusinessEntry(entryId: string) {
    requireAdminUser('delete sub business entries')
    const entry = data?.businessEntries[entryId]
    if (!entry) {
      throw new Error('Entry not found.')
    }
    await update(ref(getDatabaseOrThrow(), 'erp/businessEntries'), { [entryId]: null })
    await writeActivity('business_entry_deleted', 'finance', `Deleted a ${BUSINESS_ENTRY_LABELS[entry.kind].toLowerCase()} of ${entry.amount} from ${entry.businessName}.`)
  }

  /** An employee asks for money ahead of payday in an emergency; the office decides the amount. */
  async function requestAdvance(input: AdvanceRequestInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }

    const employee = data.employees[input.employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }
    if (employee.userId !== currentUser.id && !currentPermissions.includes('salary.edit')) {
      throw new Error('You can only request an advance for yourself.')
    }
    if (employee.approvalStatus !== 'approved') {
      throw new Error(`${employee.name}'s joining form has not been approved yet.`)
    }

    const amount = Number(input.amount)
    if (!(amount > 0)) {
      throw new Error('Enter the amount needed.')
    }
    const reason = input.reason.trim()
    if (!reason) {
      throw new Error('Explain the emergency.')
    }
    if (Object.values(data.advanceRequests).some((request) => request.employeeId === employee.id && request.status === 'pending')) {
      throw new Error(`${employee.name} already has an advance request waiting for the office.`)
    }

    const now = new Date().toISOString()
    const request: AdvanceRequestRecord = {
      id: createId('advance_request'),
      employeeId: employee.id,
      employeeName: employee.name,
      amount,
      reason,
      status: 'pending',
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      createdAt: now,
      updatedAt: now,
    }

    await update(ref(getDatabaseOrThrow(), 'erp/advanceRequests'), { [request.id]: request })
    await writeActivity('advance_requested', 'salary', `${employee.name} asked for an emergency advance of ${amount} BDT.`)
    await writeNotification('Emergency advance requested', `${employee.name} asked for ${amount} BDT: ${reason}`, 'warning', ['admin', 'accountant'])
  }

  /** Approving gives the employee the approved amount as an advance on this month's pay. */
  async function reviewAdvanceRequest(requestId: string, decision: 'approve' | 'reject', options: { amount?: number; method?: string; note?: string } = {}) {
    const reviewer = requireAdminUser('approve advances')
    const request = data?.advanceRequests[requestId]
    if (!data || !request) {
      throw new Error('Advance request not found.')
    }
    if (request.status !== 'pending') {
      throw new Error('This request has already been reviewed.')
    }

    const now = new Date().toISOString()
    const updates: Record<string, unknown> = {}
    let approvedAmount = 0
    let advanceId = ''

    if (decision === 'approve') {
      const employee = data.employees[request.employeeId]
      if (!employee) {
        throw new Error('Employee not found.')
      }
      approvedAmount = Number(options.amount ?? request.amount)
      if (!(approvedAmount > 0)) {
        throw new Error('Enter the amount to give.')
      }

      const date = dayKey()
      const advance: EmployeeAdvanceRecord = {
        id: createId('advance'),
        employeeId: employee.id,
        employeeName: employee.name,
        month: date.slice(0, 7),
        date,
        amount: approvedAmount,
        method: options.method?.trim() || 'cash',
        note: ['Emergency', request.reason, options.note?.trim()].filter(Boolean).join(' — '),
        givenById: reviewer.id,
        givenByName: reviewer.name,
        createdAt: now,
      }
      advanceId = advance.id
      const salary = salarySnapshot(employee, advance.month, { employeeAdvances: { [advance.id]: advance } })
      updates[`employeeAdvances/${advance.id}`] = advance
      updates[`salaries/${salary.id}`] = salary
    }

    updates[`advanceRequests/${requestId}`] = {
      ...request,
      status: decision === 'approve' ? 'approved' : 'rejected',
      ...(decision === 'approve' ? { approvedAmount, advanceId, method: options.method?.trim() || 'cash' } : {}),
      reviewNote: options.note?.trim() ?? '',
      reviewedById: reviewer.id,
      reviewedByName: reviewer.name,
      reviewedAt: now,
      updatedAt: now,
    }

    await update(ref(getDatabaseOrThrow(), 'erp'), updates)
    await writeAuditEntry({
      kind: 'advance',
      refId: requestId,
      decision: decision === 'approve' ? 'approved' : 'rejected',
      party: request.employeeName,
      summary: [request.reason, decision === 'approve' && approvedAmount !== request.amount ? `asked ${request.amount.toLocaleString()}` : '']
        .filter(Boolean)
        .join(' · '),
      amount: approvedAmount,
      submittedByName: request.submittedByName,
      submittedByRole: roleNameOf(request.submittedById),
      submittedAt: request.createdAt,
    })
    await writeActivity(
      decision === 'approve' ? 'advance_request_approved' : 'advance_request_rejected',
      'salary',
      decision === 'approve'
        ? `Approved ${approvedAmount} BDT emergency advance for ${request.employeeName}.`
        : `Refused ${request.employeeName}'s emergency advance request.`
    )
  }

  async function requestCommissionAuthorization(input: CommissionAuthorizationInput) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }

    const employee = data.employees[input.employeeId]
    if (!employee) {
      throw new Error('Employee not found.')
    }

    // The employee may apply for themselves; otherwise it takes someone who handles targets or payroll.
    const isSelf = Boolean(employee.userId && employee.userId === currentUser.id)
    const canApply =
      isSelf ||
      currentPermissions.includes('salary.view') ||
      currentPermissions.includes('sales_target.view') ||
      currentPermissions.includes('employees.edit')
    if (!canApply) {
      throw new Error('You do not have permission to apply for this employee.')
    }

    const reason = input.reason.trim()
    if (!reason) {
      throw new Error('Explain why the commission should be allowed.')
    }

    const month = input.month || currentMonthKey()
    const pay = computeMonthlyPay(data, employee, month)
    if (pay.achievementPercent >= 80) {
      throw new Error(`${employee.name} reached the target for this month; the commission is already payable.`)
    }

    const open = Object.values(data.commissionAuthorizations).find(
      (request) => request.employeeId === employee.id && request.month === month && request.status !== 'rejected'
    )
    if (open) {
      throw new Error(
        open.status === 'approved'
          ? 'The owner already authorized this month’s commission.'
          : 'A request for this month is already waiting for the owner.'
      )
    }

    const now = new Date().toISOString()
    const request: CommissionAuthorizationRecord = {
      id: createId('commission_auth'),
      employeeId: employee.id,
      employeeName: employee.name,
      month,
      reason,
      achievementPercent: pay.achievementPercent,
      status: 'pending',
      requestedById: currentUser.id,
      requestedByName: currentUser.name,
      requestedAt: now,
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp/commissionAuthorizations'), { [request.id]: request })
    await writeActivity(
      'commission_authorization_requested',
      'salary',
      `Asked the owner to authorize ${employee.name}'s ${month} commission (${pay.achievementPercent.toFixed(1)}% of target).`
    )
    await writeNotification(
      'Commission authorization requested',
      `${currentUser.name} asked to allow ${employee.name}'s commission for ${month} at ${pay.achievementPercent.toFixed(1)}% of target: ${reason}`,
      'warning',
      ['owner', 'admin']
    )
  }

  async function reviewCommissionAuthorization(requestId: string, decision: 'approve' | 'reject', note?: string) {
    if (!data || !currentUser) {
      throw new Error('You need to log in first.')
    }

    if (!canAuthorizeCommission(currentUser)) {
      throw new Error('Only the owner can authorize commission.')
    }

    const request = data.commissionAuthorizations[requestId]
    if (!request) {
      throw new Error('Request not found.')
    }

    if (request.status !== 'pending') {
      throw new Error('This request was already decided.')
    }

    const next: CommissionAuthorizationRecord = {
      ...request,
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewedById: currentUser.id,
      reviewedByName: currentUser.name,
      reviewedAt: new Date().toISOString(),
      reviewNote: note?.trim() ?? '',
    }
    const updates: Record<string, unknown> = { [`commissionAuthorizations/${requestId}`]: next }
    const employee = data.employees[request.employeeId]
    if (employee) {
      const salary = salarySnapshot(employee, request.month, { commissionAuthorizations: { [requestId]: next } })
      updates[`salaries/${salary.id}`] = salary
    }

    const db = getDatabaseOrThrow()
    await update(ref(db, 'erp'), updates)
    await writeActivity(
      decision === 'approve' ? 'commission_authorized' : 'commission_authorization_rejected',
      'salary',
      `${decision === 'approve' ? 'Authorized' : 'Refused'} ${request.employeeName}'s ${request.month} commission below target.`
    )
    await writeNotification(
      decision === 'approve' ? 'Commission authorized by owner' : 'Commission request refused',
      `${currentUser.name} ${decision === 'approve' ? 'authorized' : 'refused'} ${request.employeeName}'s commission for ${request.month}.`,
      'info',
      ['admin', 'accountant']
    )
  }

  // Screens only get the customers (and their orders, ledger, parcels) of the signed-in
  // user's zones. The actions below keep working on the full data.
  const visibleData = useMemo(() => (data ? scopeDataToUserZones(data, currentUser) : data), [currentUser, data])

  const value = useMemo<ERPContextValue>(
    () => ({
      data: visibleData,
      loading,
      error,
      users,
      currentUser,
      currentPermissions,
      login,
      isPortalUser,
      authorizedFetch,
      logout,
      changePassword,
      fetchLoginHistory,
      createUser,
      updateUser,
      deleteUser,
      createRole,
      updateRole,
      deleteRole,
      reviewRoleRequest,
      hasPermission: (permission) => currentPermissions.includes(permission),
      // Every create, edit and delete waits for the Authorizer and the Chairman.
      changesNeedApproval: true,
      reviewChangeRequest,
      saveProduct,
      deleteProduct,
      saveCustomer: viewOnlyForZone(saveCustomer),
      deleteCustomer: viewOnlyForZone(deleteCustomer),
      saveCustomerCommitment,
      deleteCustomerCommitment: viewOnlyForZone(deleteCustomerCommitment),
      reviewCustomerCommitment,
      saveZone: viewOnlyForZone(saveZone),
      deleteZone: viewOnlyForZone(deleteZone),
      saveDepot: viewOnlyForZone(saveDepot),
      deleteDepot: viewOnlyForZone(deleteDepot),
      setDealersDepot: viewOnlyForZone(setDealersDepot),
      saveDepotPrices: viewOnlyForZone(saveDepotPrices),
      saveSupplier,
      deleteSupplier,
      saveWarehouse,
      deleteWarehouse,
      recordPurchase,
      reviewPurchaseRequest,
      submitStockTransfer,
      reviewStockTransfer,
      submitStockAdjustment,
      reviewStockAdjustment,
      updateOrderStatus: viewOnlyForZone(updateOrderStatus),
      reviewOrderCancellation: viewOnlyForZone(reviewOrderCancellation),
      updateOrderItemStatus: viewOnlyForZone(updateOrderItemStatus),
      setCustomerCreditLimit: viewOnlyForZone(setCustomerCreditLimit),
      saveZonePrices: viewOnlyForZone(saveZonePrices),
      saveGeneralPrices,
      saveCashPrices,
      savePriceTiers,
      saveDealerPrices: viewOnlyForZone(saveDealerPrices),
      saveZonePriceExclusions: viewOnlyForZone(saveZonePriceExclusions),
      updateSettings,
      saveOrderStatus,
      reorderOrderStatuses,
      deleteOrderStatus,
      submitDeposit: viewOnlyForZone(submitDeposit),
      reviewDeposit: viewOnlyForZone(reviewDeposit),
      submitComplaint: viewOnlyForZone(submitComplaint),
      reviewComplaint: viewOnlyForZone(reviewComplaint),
      submitComment: viewOnlyForZone(submitComment),
      reviewComment: viewOnlyForZone(reviewComment),
      submitReplacement: viewOnlyForZone(submitReplacement),
      reviewReplacement: viewOnlyForZone(reviewReplacement),
      submitReplacementReturn: viewOnlyForZone(submitReplacementReturn),
      reviewReplacementReturn: viewOnlyForZone(reviewReplacementReturn),
      saveReturnComment: viewOnlyForZone(saveReturnComment),
      addReturnCourierImage: viewOnlyForZone(addReturnCourierImage),
      removeReturnCourierImage: viewOnlyForZone(removeReturnCourierImage),
      submitExpense,
      reviewExpense,
      saveSupplierReturn,
      deleteSupplierReturn,
      saveSupplierDocument,
      deleteSupplierDocument,
      saveSupplierProductTerm,
      deleteSupplierProductTerm,
      saveBankAccount,
      deleteBankAccount,
      submitSupplierPayment,
      reviewSupplierPayment,
      submitOrderRequest: viewOnlyForZone(submitOrderRequest),
      editOrderRequest: viewOnlyForZone(editOrderRequest),
      reviewOrderRequest: viewOnlyForZone(reviewOrderRequest),
      postDelivery: viewOnlyForZone(postDelivery),
      updateDeliveryDetails: viewOnlyForZone(updateDeliveryDetails),
      submitDelivery: viewOnlyForZone(submitDelivery),
      editSubmission: viewOnlyForZone(editSubmission),
      markAttendance,
      canTakeAttendance,
      createTask,
      updateTaskStatus,
      markNotificationRead,
      markAllNotificationsRead,
      saveExpense,
      saveInvestor,
      deleteExpense,
      saveSeller,
      deleteSeller,
      recordSellerTransaction,
      deleteSellerTransaction,
      // A zone in charge may add entries for their zone's clients; they wait for the Authorizer and the Chairman.
      recordCreditLedgerEntry,
      reviewLedgerEntryRequest: viewOnlyForZone(reviewLedgerEntryRequest),
      deleteCreditLedgerEntry: viewOnlyForZone(deleteCreditLedgerEntry),
      saveCourier: viewOnlyForZone(saveCourier),
      updateCourierStatus: viewOnlyForZone(updateCourierStatus),
      deleteCourier: viewOnlyForZone(deleteCourier),
      saveDamageProduct,
      updateDamageProductStatus,
      deleteDamageProduct,
      saveLead: viewOnlyForZone(saveLead),
      deleteLead: viewOnlyForZone(deleteLead),
      reviewLead: viewOnlyForZone(reviewLead),
      saveEmployee,
      reviewEmployee,
      issueJoiningLetter,
      deleteEmployee,
      recordSale: viewOnlyForZone(recordSale),
      saveSalaryPayment,
      saveEmployeeAdvance,
      deleteEmployeeAdvance,
      requestCommissionAuthorization: viewOnlyForZone(requestCommissionAuthorization),
      reviewCommissionAuthorization,
      requestAdvance,
      reviewAdvanceRequest,
      saveBatteryReport: viewOnlyForZone(saveBatteryReport),
      deleteBatteryReport: viewOnlyForZone(deleteBatteryReport),
      saveBusiness,
      deleteBusiness,
      submitBusinessEntry,
      reviewBusinessEntry,
      deleteBusinessEntry,
    }),
    [canTakeAttendance, currentPermissions, currentUser, data, error, isPortalUser, loading, users, visibleData, zoneViewOnly]
  )

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>
}

export function useERP() {
  const context = useContext(ERPContext)

  if (!context) {
    throw new Error('useERP must be used inside ERPProvider.')
  }

  return context
}
