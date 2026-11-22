export type PermissionDefinition = {
  id: string
  label: string
  description: string
  category: string
  action: 'view' | 'create' | 'edit' | 'delete' | 'approve'
}

export type RoleRecord = {
  id: string
  name: string
  description: string
  permissions: string[]
  /** Zones this role is limited to. Users with the role only see those zones' customers. Empty means no limit. */
  zoneIds?: string[]
  /**
   * `assigned` limits each user of the role to the zones and areas assigned to them (and to
   * their subordinates), so a user with nothing assigned sees no customers. `all` (the default)
   * only limits a user who has zones or areas assigned.
   */
  dataScope?: RoleDataScope
  /**
   * No longer used: every change now waits for the Authorizer and the Chairman, whatever the role.
   * Kept so stored roles still load.
   */
  requiresApproval?: boolean
}

export type RoleDataScope = 'all' | 'assigned'

export type RoleInput = {
  name: string
  description?: string
  permissions: string[]
  zoneIds?: string[]
  dataScope?: RoleDataScope
  requiresApproval?: boolean
}

/**
 * Credentials live in Firebase Authentication, never in the database, so this
 * record deliberately has no password field.
 */
export type UserRecord = {
  id: string
  name: string
  loginId: string
  email: string
  phone: string
  roleId: string
  title: string
  status: 'active' | 'inactive'
  /** Zones the user works in, e.g. a Zonal Manager's zone. */
  zoneIds?: string[]
  /** Areas (sub-zones) the user works in, as `subZoneKeyFor(zoneId, subZone)` keys, e.g. an Area Sales Manager's area. */
  areaKeys?: string[]
  /** The user's supervisor. Supervisors also see their subordinates' territories and officer records. */
  reportsTo?: string
  /** Additional roles an admin approved. The user gets the access of `roleId` and all of these. */
  extraRoleIds?: string[]
  /** Additional roles requested by a non-admin, which grant nothing until an admin approves them. */
  pendingRoleIds?: string[]
  /** Who last requested a pending role. */
  roleRequestedBy?: string
  /** Login info kept by the server. The password itself only lives in Firebase Authentication. */
  lastLoginAt?: string
  loginCount?: number
  passwordChangedAt?: string
  /** The user's own id when they changed it themselves, otherwise the admin who set it. */
  passwordChangedBy?: string
}

/** One sign-in, as the server recorded it. */
export type LoginHistoryEntry = {
  at: string
  method: 'email' | 'phone' | 'loginId'
  ip: string
  userAgent: string
}

export type WarehouseRecord = {
  id: string
  name: string
  location: string
}

export type SupplierRecord = {
  id: string
  /** System-generated supplier code (`PIL-SUP-0001`), given when the supplier is opened. */
  code?: string
  name: string
  company: string
  phone: string
  email: string
  location: string
  supplierType: 'local' | 'foreign' | 'importer'
  country: string
  lcNumber: string
  lcStatus: 'not-required' | 'pending' | 'opened' | 'released' | 'closed'
  productCost: number
  shippingCost: number
  customsDuty: number
  otherCost: number
  currency: string
  notes: string
  /** Products this supplier deals in, by name, as entered on the supplier form. */
  suppliedProducts: string[]
  /** What we already owed this supplier before their purchases were recorded here. */
  openingDue: number
  bankAccountName: string
  bankAccountNumber: string
  bankName: string
  bankBranch: string
  bankRoutingNumber: string
  bankSwiftCode: string
  /** bKash / Nagad / Rocket number, when the supplier takes mobile payments. */
  mobileBankingNumber: string
  nid: string
  tradeLicenseNo: string
  nomineeName: string
  nomineeNid: string
  chequeNumber: string
  supplierPhotoUrl: string
  supplierPhotoPublicId: string
  bankDocumentUrl: string
  bankDocumentPublicId: string
  nidCopyUrl: string
  nidCopyPublicId: string
  tradeLicenseCopyUrl: string
  tradeLicenseCopyPublicId: string
  passportPhotoUrl: string
  passportPhotoPublicId: string
  signatureUrl: string
  signaturePublicId: string
  /** `YYYY-MM-DD`: the day we started taking supply from this supplier, or `''` if not recorded. */
  supplyStartDate: string
  createdAt: string
  updatedAt: string
}

export type DocumentPhoto = {
  url: string
  publicId: string
}

export type CustomerRecord = {
  id: string
  /** System-generated client code (`PIL-CUS-0001`), given when the client form is opened. */
  code?: string
  name: string
  company: string
  phone: string
  email: string
  location: string
  /**
   * The dealer's balance, always worked out from their ledger (computeCustomerBalance) and saved
   * with every change to it. Negative is an advance.
   */
  due: number
  /**
   * Goes up by one with every write that changes the dealer's ledger. The server recomputes `due`
   * and only saves it if this has not moved since it read the ledger, so a stale due never wins.
   */
  ledgerRev?: number
  leadSource?: 'facebook' | 'local-marketing'
  reminderCustomer?: boolean
  nid: string
  tradeLicenseNo: string
  nomineeName: string
  nomineeNid: string
  thana: string
  district: string
  chequeNumber: string
  bankName: string
  branchName: string
  nidCopyUrl: string
  nidCopyPublicId: string
  tradeLicenseCopyUrl: string
  tradeLicenseCopyPublicId: string
  passportPhotoUrl: string
  passportPhotoPublicId: string
  bankDocumentUrl: string
  bankDocumentPublicId: string
  dealerPhotoUrl: string
  dealerPhotoPublicId: string
  signatureUrl: string
  signaturePublicId: string
  /** Photos after the first for each document (keyed like `nidCopy`); the first stays in the `…Url` field. */
  extraPhotos?: Record<string, DocumentPhoto[]>
  /** Explicit zone. When empty the zone is resolved from the customer's district. */
  zoneId?: string
  /** Most this dealer may owe; 0 or unset means no limit. Order form blocks or marks orders above it. */
  creditLimit?: number
  /** Prices only this dealer gets (product id → price). They win over depot, zone and general prices. */
  prices?: Record<string, number>
  /** When each dealer price was last saved (product id → ISO time); compared with the product's quantity prices. */
  pricesUpdatedAt?: Record<string, string>
  /** Depot the dealer belongs to. Their orders use the depot's prices and are delivered from the depot. */
  depotId?: string
  commitments?: Record<string, CustomerCommitment>
  createdAt: string
  updatedAt: string
}

export type CustomerCommitmentStatus = 'pending' | 'fulfilled'

/**
 * Where a commitment stands in its approval: a zone in charge's commitment waits for the
 * Authorizer, then for the Chairman. Unset means approved (everyone else's, and older records).
 */
export type CustomerCommitmentApproval = 'authorizer' | 'chairman' | 'approved' | 'rejected'

export type CustomerCommitment = {
  id: string
  note: string
  dueDate: string
  status: CustomerCommitmentStatus
  approvalStage?: CustomerCommitmentApproval
  /** False keeps the note off the printed ledger and its PDF/JPG. Unset means it is shown. */
  showOnPdf?: boolean
  authorizedBy?: string
  authorizedAt?: string
  approvedBy?: string
  approvedAt?: string
  rejectedBy?: string
  rejectedAt?: string
  imageUrl?: string
  imagePublicId?: string
  createdBy: string
  createdAt: string
  updatedAt: string
}

export type CustomerCommitmentInput = {
  note: string
  dueDate?: string
  status?: CustomerCommitmentStatus
  showOnPdf?: boolean
  imageUrl?: string
  imagePublicId?: string
}

/** A sub-zone inside a zone, named by an admin. `district` is only set on sub-zones from before zones were admin-defined. */
/**
 * A depot run by a depot owner. Dealers are put under it only after it is saved; they then get
 * the depot's own prices and their deliveries leave from the depot's warehouse.
 */
export type DepotRecord = {
  id: string
  name: string
  ownerName: string
  phone: string
  address: string
  zoneId: string
  /** The owner's login. That user only sees this depot's dealers. */
  ownerUserId: string
  /** Warehouse created with the depot; its dealers' deliveries leave from here. */
  warehouseId: string
  /** Depot price by product id. Products without one fall back to the zone or wholesale price. */
  prices?: Record<string, number>
  /** When each depot price was last saved (product id → ISO time); compared with the product's quantity prices. */
  pricesUpdatedAt?: Record<string, string>
  notes: string
  createdAt: string
  updatedAt: string
}

export type DepotInput = {
  name: string
  ownerName: string
  phone: string
  address?: string
  zoneId?: string
  ownerUserId?: string
  notes?: string
}

export type ZoneArea = {
  district: string
  thana: string
}

export type ZoneRecord = {
  id: string
  name: string
  /** Sub-zones, created by an admin. Dealers pick one of them; older dealers whose thana matches one fall into the zone. */
  thanas: ZoneArea[]
  /** Legacy whole-district coverage from before zones were split into thanas. */
  districts: string[]
  /** Users responsible for the zone. They only see this zone's customers on the credit sheet. */
  /** Dealers of this zone who do not follow its zone prices and keep the general price. */
  priceExcludedCustomerIds?: string[]
  managerIds: string[]
  createdAt: string
  updatedAt: string
}

export type ZoneInput = {
  name: string
  thanas?: ZoneArea[]
  districts?: string[]
  managerIds?: string[]
}

export type ProductStatus = 'active' | 'low-stock' | 'out-of-stock'

export type ProductRecord = {
  id: string
  name: string
  category: string
  brand: string
  sku: string
  serialNumber?: string
  warrantyMonths?: number
  /** The main warehouse: the default in forms. Stock itself is kept per warehouse in `stockByWarehouse`. */
  warehouseId: string
  supplierId: string
  purchasePrice: number
  sellingPrice: number
  wholesalePrice: number
  /**
   * Units that can still be sold: everything on the shelves (`stockByWarehouse`) less `reservedQty`.
   * Stored and moved with the warehouse counts in the same update (see `planStockMoves`).
   */
  stockQty: number
  /**
   * Units on the shelf in each warehouse, by warehouse id. Missing on products not yet migrated:
   * their whole stock is then in their main warehouse (`warehouseStock` reads it that way).
   */
  stockByWarehouse?: Record<string, number>
  /** Units in approved orders that are not posted for delivery yet: sold, but still in a warehouse. */
  reservedQty?: number
  minStock: number
  maxStock: number
  status: ProductStatus
  description: string
  imageUrl?: string
  imagePublicId?: string
  /** Zone-specific selling price by zone id; the order form falls back to the wholesale price. */
  zonePrices?: Record<string, number>
  /** When each zone price was last saved (zone id → ISO time); compared with `priceTiersUpdatedAt`. */
  zonePricesUpdatedAt?: Record<string, string>
  /**
   * Quantity prices for every dealer, lowest minimum first; the first is minimum 1 and equals
   * `wholesalePrice`. A dealer, depot or zone price saved after `priceTiersUpdatedAt` wins over them.
   */
  priceTiers?: PriceTier[]
  priceTiersUpdatedAt?: string
  /** The one price every dealer pays on a cash sale; quantity prices do not apply. Missing means none. */
  cashPrice?: number
  createdAt: string
  updatedAt: string
}

/** One quantity price: from `minQty` units up, each unit costs `price`. */
export type PriceTier = {
  minQty: number
  price: number
}

/** The id of a configured status (`settings.orderStatuses`); the defaults are pending, ready, shipped, completed and hold. */
export type OrderStatus = string
export type PaymentStatus = 'unpaid' | 'partial' | 'paid'

export type OrderItem = {
  productId: string
  productName: string
  quantity: number
  unitPrice: number
  purchasePrice: number
  /** The unit price came from the product's quantity prices; `tierMinQty` is the minimum of the tier used. */
  quantityPrice?: boolean
  tierMinQty?: number
  /** Priced at the product's cash price. A cash-sale line without it had no cash price and used the normal price. */
  cashPrice?: boolean
  /**
   * This product's own step in the workflow; the order's `status` is worked out from its lines
   * (`deriveOrderStatus`). Missing on lines saved before lines had a status: they follow the order.
   */
  status?: OrderStatus
  /** When this product was delivered; set and cleared like the order's `deliveredAt`. */
  deliveredAt?: string | null
}

/** How the dealer pays: on credit (the usual, quantity prices apply) or in cash (the cash price). */
export type SaleType = 'credit' | 'cash'

export type OrderRecord = {
  id: string
  billNumber: string
  customerId: string
  customerName: string
  salesPersonId: string
  salesPersonName: string
  status: OrderStatus
  paymentStatus: PaymentStatus
  total: number
  subtotal?: number
  discount?: number
  paid: number
  /** This order's due only. */
  due: number
  /**
   * The dealer's due just before this order and the due including it, frozen when the order is
   * approved; later payments and orders never change them. Missing on orders from before this was added.
   */
  previousDue?: number
  totalDueAfter?: number
  /**
   * The dealer's zone and sub-zone when the order was approved, so the order stays in that zone
   * if the dealer moves later. Missing on older orders and for dealers without a zone; those
   * follow the dealer's current zone. `subZoneKey` is a `subZoneKeyFor` key, empty without a sub-zone.
   */
  zoneId?: string
  zoneName?: string
  subZoneKey?: string
  subZoneName?: string
  /** The planned delivery date chosen on the order form. */
  deliveryDate: string
  /**
   * When the goods were actually delivered: set when the delivery document is submitted or the
   * order moves to a status that counts as delivered, cleared when it moves to one that does not.
   * Missing until then, and on older orders.
   */
  deliveredAt?: string
  paymentDueDate: string
  dueReference: 'owner' | 'courier' | 'bank' | 'bkash' | 'nagad' | 'dbbl' | ''
  overdueNotified?: boolean
  /** The employee credited with the sale (commission etc.), chosen on the order form. */
  employeeId?: string
  employeeName?: string
  courierName?: string
  /** Submitted although it took the dealer over their credit limit. */
  overCreditLimit?: boolean
  /** Credit or cash sale; missing on orders from before it was asked, which were credit. */
  saleType?: SaleType
  /** Set once an approved order is posted for delivery. */
  delivery?: OrderDelivery
  /**
   * Where the order's stock is. `reserved`: held against the products' totals since approval, not
   * yet taken from a warehouse. `delivered`: taken from `delivery.warehouseId` when it was posted.
   * `released`: given back when the order moved to a cancelling status. Missing on orders from
   * before stock was kept per warehouse; their stock already came off and is never moved again.
   */
  stockState?: OrderStockState
  createdAt: string
  items: OrderItem[]
}

export type OrderStockState = 'reserved' | 'delivered' | 'released'

/** `posted`: sent out, waiting for the delivery document. `submitted`: document received and sent to the audit. */
export type DeliveryStatus = 'posted' | 'submitted'

/** The delivery of an approved order: where it left from, who took it, and the signed delivery document. */
export type OrderDelivery = {
  status: DeliveryStatus
  warehouseId: string
  warehouseName: string
  /** Employee who takes the goods. */
  deliveryManId: string
  deliveryManName: string
  courierName: string
  trackingNumber: string
  vehicle: string
  deliveryCharge: number
  note: string
  documentUrl: string
  documentPublicId: string
  postedById: string
  postedByName: string
  postedAt: string
  submittedById: string
  submittedByName: string
  submittedAt: string
  updatedAt: string
}

export type DeliveryPostInput = {
  warehouseId: string
  deliveryManId: string
  courierName: string
}

/** Details that can be filled in after posting, until the delivery is submitted. */
export type DeliveryDetailsInput = DeliveryPostInput & {
  trackingNumber: string
  vehicle: string
  deliveryCharge: number
  note: string
}

export type PurchaseRecord = {
  id: string
  productId: string
  productName: string
  supplierId: string
  supplierName: string
  quantity: number
  unitCost: number
  currency: string
  total: number
  status: 'pending' | 'received'
  /** Product stock just before and after this purchase was received; missing on older purchases. */
  stockBefore?: number
  stockAfter?: number
  /** The approved purchase request it came from; missing on older purchases. */
  requestId?: string
  /** How the quantity was split between warehouses; missing on older purchases. */
  allocations?: WarehouseQty[]
  /** The received date entered on the form (for older purchases, when it was saved). */
  createdAt: string
}

/** A stock-in from the Receive purchase form. Stock and the supplier's balance only change once it gets final approval. */
export type PurchaseRequestRecord = {
  id: string
  productId: string
  productName: string
  supplierId: string
  supplierName: string
  quantity: number
  unitCost: number
  currency: string
  total: number
  /** The received date entered on the form; the purchase is posted on this date. */
  date: string
  /**
   * The warehouses the quantity goes into; they add up to `quantity`. Missing on requests from
   * before stock was kept per warehouse: those go into the product's main warehouse.
   */
  allocations?: WarehouseQty[]
  status: DepositStatus
  submittedById: string
  submittedByName: string
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  /** The purchase created on approval. */
  purchaseId?: string
  createdAt: string
  updatedAt: string
}

/** A quantity in one warehouse: a line of a purchase's or an opening stock's split. */
export type WarehouseQty = {
  warehouseId: string
  warehouseName: string
  quantity: number
}

/** Who submitted, authorized and approved a stock transfer or adjustment. */
type StockRequestApproval = {
  status: DepositStatus
  submittedById: string
  submittedByName: string
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

/** Stock moved from one warehouse to another. Nothing moves until the final approval. */
export type StockTransferRecord = StockRequestApproval & {
  id: string
  productId: string
  productName: string
  fromWarehouseId: string
  fromWarehouseName: string
  toWarehouseId: string
  toWarehouseName: string
  quantity: number
  /** The transfer date entered on the form. */
  date: string
  note: string
}

export type StockTransferInput = {
  productId: string
  fromWarehouseId: string
  toWarehouseId: string
  quantity: number
  date?: string
  note?: string
}

/** `opening` is the stock a product starts with, entered on Add product. */
export type StockAdjustmentReason = 'opening' | 'count_correction' | 'damage' | 'lost' | 'other'

/**
 * Stock added or taken off by hand: a count correction, damage, loss, or a new product's opening
 * stock. Nothing changes until the final approval.
 */
export type StockAdjustmentRecord = StockRequestApproval & {
  id: string
  productId: string
  productName: string
  reason: StockAdjustmentReason
  /**
   * The change in each warehouse, + or −. An adjustment has one line; an opening stock may be split
   * over several warehouses.
   */
  lines: WarehouseQty[]
  /** The sum of `lines`. */
  quantity: number
  note: string
  /** The adjustment date entered on the form. */
  date: string
}

export type StockAdjustmentInput = {
  productId: string
  reason: StockAdjustmentReason
  lines: Array<{ warehouseId: string; quantity: number }>
  note?: string
  date?: string
}

/**
 * What changed a warehouse's count. `starting_balance` is the count when the history began
 * (scripts/stock-history-starting-balance.mjs); `return` is stock put back into a warehouse, as
 * when a posted delivery is moved to another one.
 */
export type StockMovementType =
  | 'starting_balance'
  | 'purchase'
  | 'opening'
  | 'transfer_in'
  | 'transfer_out'
  | 'sale'
  | 'return'
  | 'adjustment'
  | 'damage'
  /** Products given to a supplier as payment (Payment Form, Goods / Products). */
  | 'goods_payment'

/**
 * One change to one warehouse's count of one product, at `stockMovements/{id}` (outside `erp`,
 * so it is not loaded with the rest; see src/lib/erp/stockHistory.ts). Written in the same update
 * as the change itself, and never edited.
 */
export type StockMovementRecord = {
  id: string
  /** Business date, `YYYY-MM-DD`: the received, transfer, adjustment or delivery date. */
  date: string
  productId: string
  productName: string
  warehouseId: string
  warehouseName: string
  type: StockMovementType
  /** + into the warehouse, − out of it. */
  change: number
  /** The warehouse's count of the product after this change. */
  balance: number
  refKind: 'purchase' | 'order' | 'transfer' | 'adjustment' | 'supplier_payment' | 'system'
  refId: string
  /** Purchase "product from supplier", order bill number, "Dhaka → Chattogram", adjustment reason. */
  refLabel: string
  byId: string
  byName: string
  createdAt: string
  /** `productId|date` and `warehouseId|date`: one product's or warehouse's rows in date order, for queries. */
  productDay: string
  warehouseDay: string
}

export type TaskStatus = 'pending' | 'in-progress' | 'done'
export type TaskPriority = 'low' | 'medium' | 'high'

export type TaskRecord = {
  id: string
  title: string
  description: string
  module: 'inventory' | 'sales' | 'support' | 'warehouse'
  status: TaskStatus
  priority: TaskPriority
  assigneeId: string
  assigneeName: string
  dueDate: string
  createdBy: string
  createdAt: string
}

export type NotificationRecord = {
  id: string
  title: string
  body: string
  level: 'info' | 'warning' | 'critical'
  read: boolean
  createdAt: string
  roles?: string[]
  /** Users it is meant for, such as the submitter of a rejected item; shown alongside `roles`. */
  userIds?: string[]
}

export type ActivityRecord = {
  id: string
  action: string
  module: string
  message: string
  userId: string
  userName: string
  createdAt: string
}

export type SettingsRecord = {
  companyName: string
  currency: string
  timezone: string
  /** On: orders over a dealer's credit limit are refused. Off: they go through, marked over-limit. */
  blockOverLimitOrders?: boolean
  /** Payment methods offered on the deposit form (UCB, IBBL, DBBL, Cash...), managed by admins. */
  depositMethods?: string[]
  /** Courier companies offered on every courier field, managed in Central Management. Missing means the defaults. */
  courierCompanies?: string[]
  /** Extra expense categories added by admins, on top of DEFAULT_EXPENSE_CATEGORIES. */
  expenseCategories?: string[]
  /** Users an admin allowed to take attendance, on top of roles that have `attendance.edit`. */
  attendanceHandlerIds?: string[]
  /** Users an admin put in charge of inventory, stock and warehouses, on top of roles that have `inventory.edit`. */
  inventoryManagerIds?: string[]
  /** The order statuses admins configured, keyed by id; missing means DEFAULT_ORDER_STATUSES. */
  orderStatuses?: Record<string, OrderStatusConfig>
}

/** A colour from the fixed badge palette, so every status stays readable in light and dark mode. */
export type OrderStatusColor = 'slate' | 'sky' | 'amber' | 'emerald' | 'violet' | 'rose' | 'orange' | 'teal'

/** One step of the order workflow. The id never changes, so renaming keeps every order on it. */
export type OrderStatusConfig = {
  id: string
  label: string
  color: OrderStatusColor
  order: number
  /** The order is finished: it no longer counts as open. */
  isFinal: boolean
  /**
   * Moving an order to this status stamps its delivered date; moving it to a status without it
   * clears the date. Separate from `isFinal`, so a final step such as "Cancelled" is not a delivery.
   * Lists saved before this existed lack it; `getOrderStatuses` then gives it to Completed only.
   */
  isDelivered: boolean
  /**
   * The order is called off: moving it here gives its reserved stock back, and moving it out holds
   * the stock again. Missing on statuses saved before this existed (false).
   */
  isCancelled?: boolean
}

export type AttendanceStatus = 'present' | 'absent'

/** One employee's attendance for one day. */
export type AttendanceMark = {
  status: AttendanceStatus
  markedById: string
  markedByName: string
  markedAt: string
}

/** Fixed TA is a flat amount; actual TA is the sum of the daily travel entries. */
export type TaType = 'fixed' | 'actual'

export type TaDailyEntry = {
  date: string
  from: string
  to: string
  reason: string
  /** Who travelled. */
  person: string
  /** Bus, CNG, Own Bike... For an own bike/car the amount is the petrol bill. */
  vehicle: string
  amount: number
}

/** Expenses entered on the finance page have no status and count as approved. */
export type ExpenseRecord = {
  id: string
  category: string
  amount: number
  note: string
  date: string
  createdBy: string
  createdByName: string
  createdAt: string
  /** Who spent the money (may differ from who entered it). */
  expenseBy?: string
  documentUrl?: string
  documentPublicId?: string
  taType?: TaType
  taEntries?: TaDailyEntry[]
  /** DA claims from the attendance sheet: the employee and month (`YYYY-MM`) it pays for. */
  employeeId?: string
  daMonth?: string
  status?: DepositStatus
  /** Set once the Authorizer accepts it; the Chairman gives the final approval after that. */
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  edits?: SubmissionEdit[]
}

export type SellerRecord = {
  id: string
  name: string
  phone: string
  location: string
  notes: string
  createdAt: string
  updatedAt: string
}

export type SellerTransactionRecord = {
  id: string
  sellerId: string
  sellerName: string
  date: string
  itemsTaken: string
  takenValue: number
  cashGiven: number
  goodsBroughtDescription: string
  iReceiveAmount: number
  theyReceiveAmount: number
  createdAt: string
}

export type CreditLedgerEntryRecord = {
  id: string
  customerId: string
  customerName: string
  date: string
  particulars: string
  qty: number
  unitPrice: number
  debit: number
  credit: number
  /**
   * `opening`: the dealer's opening due, kept in step with the customer form.
   * `order_cancelled` / `order_reinstated`: written when a cancellation (or reinstatement) of the
   * order `orderId` gets final approval; a debit taking the bill off the sheet, or a credit putting it back.
   */
  kind?: 'opening' | OrderReversalKind
  orderId?: string
  billNumber?: string
  createdAt: string
}

export type OrderReversalKind = 'order_cancelled' | 'order_reinstated'

/** `cancel`: move an approved order to a cancelling status. `reinstate`: move a cancelled one back out. */
export type OrderCancellationAction = 'cancel' | 'reinstate'

/**
 * Cancelling an approved order (or reinstating a cancelled one) changes the dealer's due, so it
 * waits for the Authorizer and the Chairman. Final approval moves the order to `toStatus`, writes
 * the reversing (or restoring) ledger line and gives back (or holds again) its stock, together.
 */
export type OrderCancellationRequestRecord = {
  id: string
  action: OrderCancellationAction
  orderId: string
  billNumber: string
  customerId: string
  customerName: string
  fromStatus: string
  toStatus: string
  /** The bill net of discount: what the ledger line takes off (or puts back). */
  amount: number
  /** Paid on the order; it stays on the sheet, so after a cancellation it is the dealer's advance. */
  paid: number
  status: DepositStatus
  zoneId?: string
  submittedById: string
  submittedByName: string
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  /** The ledger line written on final approval; missing when none was needed. */
  entryId?: string
  createdAt: string
  updatedAt: string
}

export type DepositStatus = 'pending' | 'approved' | 'rejected'

/**
 * A ledger entry a zone in charge made for a client of their zone. It goes to the zone's
 * Authorizer, then the Chairman, and only lands on the client's sheet once approved.
 */
export type LedgerEntryRequestRecord = {
  id: string
  customerId: string
  customerName: string
  date: string
  particulars: string
  qty: number
  unitPrice: number
  debit: number
  credit: number
  status: DepositStatus
  submittedById: string
  submittedByName: string
  /** Set once the Authorizer accepts it; the Chairman gives the final approval after that. */
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  /** The dealer's zone when it was submitted, so it goes to that zone's Authorizer. */
  zoneId?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  /** The ledger entry written on approval. */
  entryId?: string
  createdAt: string
  updatedAt: string
}

/** One admin edit of a submission before approval: who changed it and what each field was. */
export type SubmissionEdit = {
  byId: string
  byName: string
  byRole: string
  at: string
  changes: Array<{ field: string; from: string; to: string }>
}

/** An order from the order form. Nothing touches stock or the dealer's due until an admin approves it and the order is created. */
export type OrderRequestRecord = {
  id: string
  customerId: string
  customerName: string
  employeeId: string
  employeeName: string
  items: OrderItem[]
  /** Sum of the lines; `total` is what the dealer pays after the discount. */
  subtotal?: number
  discount?: number
  total: number
  paid: number
  due: number
  orderDate: string
  deliveryDate: string
  courierName: string
  /** Set from the Order Form's Payment section; carried onto the order on approval. */
  paymentDueDate?: string
  dueReference?: OrderRecord['dueReference']
  billNumber?: string
  overCreditLimit: boolean
  /** Credit or cash sale; missing on requests from before it was asked, which were credit. */
  saleType?: SaleType
  status: DepositStatus
  submittedById: string
  submittedByName: string
  submittedByRole: string
  /** Set once the Authorizer accepts it; the Chairman gives the final approval after that. */
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  /** The dealer's zone when it was submitted, so it goes to that zone's Authorizer. */
  zoneId?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  /** The order created on approval. */
  orderId?: string
  edits?: SubmissionEdit[]
  createdAt: string
  updatedAt: string
}

export type OrderRequestEdit = {
  items: Array<{ productId: string; quantity: number; unitPrice: number; quantityPrice?: boolean; tierMinQty?: number; cashPrice?: boolean }>
  paid: number
  deliveryDate: string
  courierName: string
}

export type EditableSubmissionKind = 'deposits' | 'supplierPayments' | 'expenses'

/** Fields an admin may correct on a pending deposit, supplier payment or expense. */
export type SubmissionPatch = {
  amount?: number
  date?: string
  note?: string
  method?: string
  purpose?: string
  category?: string
}

export type AuditKind =
  | 'order'
  | 'deposit'
  | 'supplier_payment'
  | 'expense'
  | 'purchase'
  | 'stock_transfer'
  | 'stock_adjustment'
  | 'delivery'
  | 'change'
  | 'order_status'
  | 'order_cancellation'
  | 'employee'
  | 'advance'
  | 'business'

export type ChangeRequestKind = 'customer' | 'supplier' | 'credit_entry' | 'expense'
export type ChangeRequestAction = 'create' | 'update' | 'delete'

/**
 * A change to a dealer, supplier, credit sheet entry or expense. Nothing changes until the
 * Authorizer accepts it and the Chairman gives final approval; that applies the change as requested.
 */
export type ChangeRequestRecord = {
  id: string
  kind: ChangeRequestKind
  action: ChangeRequestAction
  /** The record being updated or deleted; empty for a create. */
  targetId: string
  /** Name of the dealer, supplier or expense category, for the approval list. */
  targetName: string
  /** The input the change is applied with; absent for a delete. */
  input?: CustomerInput | SupplierInput | CreditLedgerEntryInput | ExpenseInput
  status: DepositStatus
  submittedById: string
  submittedByName: string
  /** Set once the Authorizer accepts it; the Chairman gives the final approval after that. */
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

/** A reviewed submission, listed by day on the Daily Audit page. */
export type AuditEntryRecord = {
  id: string
  /** `YYYY-MM-DD` of the review. */
  day: string
  kind: AuditKind
  refId: string
  /** `changed` is an order status change, which is recorded but needs no approval. */
  decision: 'approved' | 'rejected' | 'changed'
  party: string
  summary: string
  amount: number
  submittedByName: string
  submittedByRole: string
  submittedAt: string
  reviewedByName: string
  reviewedByRole: string
  reviewedAt: string
  /** "Edited by Name (Role): field, field" lines, empty when nobody edited it. */
  edits: string[]
}

/** A dealer payment entered by staff; it only lowers the dealer's due once an admin approves it. */
export type DepositRecord = {
  id: string
  customerId: string
  customerName: string
  date: string
  amount: number
  method: string
  note: string
  status: DepositStatus
  submittedById: string
  submittedByName: string
  /** Set once the Authorizer accepts it; the Chairman gives the final approval after that. */
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  /** The dealer's zone when it was submitted, so it goes to that zone's Authorizer. */
  zoneId?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  /** The credit-sheet entry its approval created. */
  entryId?: string
  edits?: SubmissionEdit[]
  createdAt: string
  updatedAt: string
}

export type DepositInput = {
  customerId: string
  date?: string
  amount: number
  method: string
  note?: string
}

/** What a complaint is about. Only `replacement` complaints can be linked to a Replacement Form. */
export type ComplaintType = 'replacement' | 'service' | 'other'

/**
 * One product on a complaint, replacement or replacement return. A form can carry several.
 * The record's top-level product fields summarise these lines for older screens.
 */
export type ProductLine = {
  productId: string
  productName: string
  quantity: number
  serialNumber?: string
  guaranteeDate?: string
  /** On a return line: the replacement this piece comes back against (falls back to the return's own `replacementId`). */
  replacementId?: string
  /** A note about this one product. */
  comment?: string
}

/** A note kept on a product still due back from a replacement, e.g. "dealer will send next week". */
export type ReturnComment = {
  text: string
  byId: string
  byName: string
  at: string
}

/** A product complaint raised by an SR or customer; an admin approves it before service work starts. */
export type ComplaintRecord = {
  id: string
  /** Older complaints have no type; they are treated as product return / replacement. */
  complaintType?: ComplaintType
  /** Every product on the complaint. Older complaints have only the top-level product. */
  items?: ProductLine[]
  customerId: string
  customerName: string
  productId: string
  productName: string
  guaranteeDate: string
  serialNumber: string
  problem: string
  endCustomerName: string
  endCustomerPhone: string
  endCustomerAddress: string
  status: DepositStatus
  submittedById: string
  submittedByName: string
  /** `portal` when the dealer filed it themselves from the dealer portal. */
  source?: 'portal'
  /** The replacement given against this complaint, kept in step by the Replacement Form. */
  replacementId?: string
  replacementStatus?: DepositStatus
  /** True when that replacement was a pre-replacement (given before the faulty product came back). */
  preReplacement?: boolean
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

export type ComplaintInput = {
  customerId: string
  complaintType: ComplaintType
  items: ProductLine[]
  problem: string
  endCustomerName: string
  endCustomerPhone: string
  endCustomerAddress: string
}

/** A comment written for a dealer; an admin authorizes it before it counts as official. */
export type CommentRecord = {
  id: string
  /** Running number, e.g. CM-0001, shown on the printout. */
  commentNo: string
  customerId: string
  customerName: string
  subject: string
  comment: string
  status: DepositStatus
  submittedById: string
  submittedByName: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  reviewNote?: string
  createdAt: string
  updatedAt: string
}

export type CommentInput = {
  customerId: string
  subject: string
  comment: string
}

/** A replacement request raised by an SR for a dealer's faulty product; an admin approves it before the swap. */
export type ReplacementRecord = {
  id: string
  /** Every product replaced. Older replacements have only the top-level product. */
  items?: ProductLine[]
  customerId: string
  customerName: string
  productId: string
  productName: string
  guaranteeDate: string
  serialNumber: string
  problem: string
  /** What was done for the dealer / client to resolve the problem. */
  solution?: string
  note: string
  /** How many pieces were replaced; older records are one piece. */
  quantity?: number
  /** Courier the replacement went out with. */
  courierName?: string
  /** The complaint this replacement was given against, if any. */
  complaintId?: string
  /** True when the dealer got the replacement before sending the faulty product back. */
  preReplacement?: boolean
  /** Per product id: a note about the faulty pieces still to come back. */
  returnComments?: Record<string, ReturnComment>
  status: DepositStatus
  submittedById: string
  submittedByName: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

export type ReplacementInput = {
  customerId: string
  items: ProductLine[]
  problem: string
  solution?: string
  note?: string
  courierName?: string
  complaintId?: string
  preReplacement?: boolean
}

/** A replaced product the dealer sends back; an admin approves the return. */
export type ReplacementReturnRecord = {
  id: string
  /** The approved replacement these faulty products are coming back against. */
  replacementId?: string
  /** Every product returned. Older returns have only the top-level product. */
  items?: ProductLine[]
  customerId: string
  customerName: string
  productId: string
  productName: string
  date: string
  note: string
  /** How many faulty pieces came back; older records are one piece. */
  quantity?: number
  /** Courier the faulty pieces came back with. */
  courierName?: string
  /** Courier receipt / parcel booking slip photos, added after final approval as proof of shipment. Keyed by id. */
  courierImages?: Record<string, CourierImageRecord>
  status: DepositStatus
  submittedById: string
  submittedByName: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

/** A courier receipt or parcel booking slip photo kept on an approved replacement return. */
export type CourierImageRecord = {
  id: string
  url: string
  publicId: string
  uploadedById: string
  uploadedByName: string
  uploadedAt: string
}

export type ReplacementReturnInput = {
  customerId: string
  replacementId?: string
  items: ProductLine[]
  date: string
  note?: string
  courierName?: string
}

/** `sent`: faulty products handed back to the supplier. `received`: replacements the supplier gave back for them. */
export type SupplierReturnDirection = 'sent' | 'received'

/** One line of a supplier's product return sheet. What was sent minus what was received is still due as replacement. */
export type SupplierReturnRecord = {
  id: string
  supplierId: string
  supplierName: string
  direction: SupplierReturnDirection
  /** Empty when the product was typed in and is not in the product list. */
  productId: string
  productName: string
  quantity: number
  date: string
  note: string
  /** Serial numbers of the pieces, when known. */
  serialNumber?: string
  /** Courier the pieces went out or came back with. */
  courierName?: string
  /** What was wrong with the faulty pieces. */
  problem?: string
  /** What the supplier did about it: replaced, repaired, credited... */
  solution?: string
  /** Damage report this line came from (Damage Products section). */
  damageProductId?: string
  createdById: string
  createdByName: string
  createdAt: string
  updatedAt: string
}

export type SupplierReturnInput = {
  supplierId: string
  direction: SupplierReturnDirection
  productId?: string
  productName: string
  quantity: number
  date: string
  note?: string
  serialNumber?: string
  courierName?: string
  problem?: string
  solution?: string
  damageProductId?: string
}

/** What we agreed with a supplier for one product: when supply started, the promised supply value, and notes. */
export type SupplierProductTermRecord = {
  id: string
  supplierId: string
  /** Empty when the product is typed in and is not in the product list. */
  productId: string
  productName: string
  /** `YYYY-MM-DD`, or `''`: then the first purchase date is shown. */
  startDate: string
  /** Total value of the products the supplier has promised to supply. */
  supplyValue: number
  notes: string
  updatedById: string
  updatedByName: string
  createdAt: string
  updatedAt: string
}

export type SupplierProductTermInput = {
  /** Set to update an existing record. */
  id?: string
  supplierId: string
  productId?: string
  productName: string
  startDate?: string
  supplyValue?: number
  notes?: string
}

export type SupplierDocumentCategory = 'agreement' | 'lc' | 'invoice' | 'shipping' | 'customs' | 'license' | 'other'

/** A file kept in a supplier's document library (agreement, LC copy, invoice, ...): a photo or a PDF. */
export type SupplierDocumentRecord = {
  id: string
  supplierId: string
  supplierName: string
  title: string
  category: SupplierDocumentCategory
  url: string
  publicId: string
  fileName: string
  /** `YYYY-MM-DD`: the date on the document (issue date), or `''`. */
  documentDate: string
  note: string
  createdById: string
  createdByName: string
  createdAt: string
  updatedAt: string
}

export type SupplierDocumentInput = {
  supplierId: string
  title: string
  category: SupplierDocumentCategory
  url: string
  publicId: string
  fileName: string
  documentDate?: string
  note?: string
}

/** `sender`: a company account payments go out from. `receiver`: an account payments go to (often a supplier's). */
export type BankAccountSide = 'sender' | 'receiver'

/** A bank account an admin keeps on file for the supplier payment form. */
export type BankAccountRecord = {
  id: string
  side: BankAccountSide
  bankName: string
  accountName: string
  accountNumber: string
  branch: string
  routingNumber: string
  /** Receiver accounts may belong to one supplier; the payment form offers them first for that supplier. */
  supplierId?: string
  createdAt: string
  updatedAt: string
}

export type BankAccountInput = {
  side: BankAccountSide
  bankName: string
  accountName: string
  accountNumber: string
  branch?: string
  routingNumber?: string
  supplierId?: string
}

/** `goods`: we pay the supplier with products instead of money; it is approved like a bank or cash payment. */
export type SupplierPaymentMethod = 'bank' | 'cash' | 'goods'

/** A payment to a supplier entered by staff; it counts as paid only once an admin approves it. */
export type SupplierPaymentRecord = {
  id: string
  supplierId: string
  supplierName: string
  date: string
  method: SupplierPaymentMethod
  /** Bank only: a sender account id, or `cash` when cash was deposited straight into the receiving bank. */
  fromAccountId: string
  /** Bank only: readable source, kept so the record survives the account being edited or removed. */
  fromLabel: string
  toAccountId: string
  toLabel: string
  sendingType: string
  /** Cash only: who took the cash. */
  cashReceiver: string
  /** Deposit proof (company voucher, bank slip). Required for cash and for cash deposited to a bank. */
  proofUrl: string
  proofPublicId: string
  amount: number
  purpose: string
  note: string
  /** Goods only: the product given, empty when typed in and not in the product list. */
  goodsProductId?: string
  goodsProductName?: string
  goodsQuantity?: number
  goodsUnitPrice?: number
  /** Goods from the product list only: the warehouse they leave; stock drops there on final approval. */
  goodsWarehouseId?: string
  goodsWarehouseName?: string
  /** Goods only: where the goods are sent and the receiver's phone. */
  deliveryAddress?: string
  receiverPhone?: string
  status: DepositStatus
  submittedById: string
  submittedByName: string
  /** Set once the Authorizer accepts it; the Chairman gives the final approval after that. */
  authorizedById?: string
  authorizedByName?: string
  authorizedAt?: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  edits?: SubmissionEdit[]
  createdAt: string
  updatedAt: string
}

export type SupplierPaymentInput = {
  supplierId: string
  date?: string
  method: SupplierPaymentMethod
  fromAccountId?: string
  toAccountId?: string
  sendingType?: string
  cashReceiver?: string
  proofUrl?: string
  proofPublicId?: string
  amount: number
  purpose: string
  note?: string
  goodsProductId?: string
  goodsProductName?: string
  goodsQuantity?: number
  goodsUnitPrice?: number
  goodsWarehouseId?: string
  deliveryAddress?: string
  receiverPhone?: string
}

export type DamageProductStatus ='pending' | 'sent-to-office' | 'received' | 'resolved'

export type DamageProductRecord = {
  id: string
  /** Inventory product the report is for; empty when the name was typed in. */
  productId?: string
  productName: string
  /** Supplier the damaged product came from, so it can go to the Suppliers Replacement Sheet. */
  supplierId?: string
  supplierName?: string
  serialNumber?: string
  quantity: number
  zone: string
  reportedDate: string
  sentDate?: string
  receivedDate?: string
  reason: string
  notes: string
  status: DamageProductStatus
  createdAt: string
  updatedAt: string
}

export type LeadBusinessType = 'retailer' | 'wholesaler' | 'distributor' | 'other'

export type LeadPotential = 'high' | 'medium' | 'low'

/** A submitted lead waits as `pending` until an approver accepts it; only approved leads are active. */
export type LeadApprovalStatus = 'pending' | 'approved' | 'rejected'

/** A shop or area an officer visited: a possible future customer (the sales pipeline). */
export type LeadRecord = {
  id: string
  shopName: string
  ownerName: string
  businessType: LeadBusinessType
  address: string
  /** Primary phone number. */
  phone: string
  /** Primary WhatsApp number. */
  whatsapp: string
  /** Additional contact numbers beyond the primary ones. */
  extraPhones?: string[]
  extraWhatsapps?: string[]
  bannerPhotoUrl: string
  bannerPhotoPublicId: string
  visitingCardUrl: string
  visitingCardPublicId: string
  /** The shop's reputation in the market. */
  reputation: string
  potential: LeadPotential
  notes: string
  zoneId?: string
  /** Area (sub-zone) inside the zone. */
  area?: string
  /** Missing on leads saved before approvals existed: those count as approved. */
  status?: LeadApprovalStatus
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  rejectionReason?: string
  createdById: string
  createdByName: string
  createdAt: string
  updatedAt: string
}

export type CourierStatus = 'in-transit' | 'delivered' | 'returned' | 'cod-collected'

export type CourierRecord = {
  id: string
  customerId?: string
  customerName: string
  billNumber: string
  courierName: string
  productDescription: string
  quantity: number
  codAmount: number
  sentDate: string
  status: CourierStatus
  createdAt: string
  updatedAt: string
}

export type ERPData = {
  permissions: Record<string, PermissionDefinition>
  roles: Record<string, RoleRecord>
  users: Record<string, UserRecord>
  warehouses: Record<string, WarehouseRecord>
  suppliers: Record<string, SupplierRecord>
  customers: Record<string, CustomerRecord>
  zones: Record<string, ZoneRecord>
  depots: Record<string, DepotRecord>
  products: Record<string, ProductRecord>
  orders: Record<string, OrderRecord>
  purchases: Record<string, PurchaseRecord>
  tasks: Record<string, TaskRecord>
  notifications: Record<string, NotificationRecord>
  activities: Record<string, ActivityRecord>
  expenses: Record<string, ExpenseRecord>
  sellers: Record<string, SellerRecord>
  sellerTransactions: Record<string, SellerTransactionRecord>
  creditLedgerEntries: Record<string, CreditLedgerEntryRecord>
  ledgerEntryRequests: Record<string, LedgerEntryRequestRecord>
  orderCancellationRequests: Record<string, OrderCancellationRequestRecord>
  deposits: Record<string, DepositRecord>
  complaints: Record<string, ComplaintRecord>
  comments: Record<string, CommentRecord>
  replacements: Record<string, ReplacementRecord>
  replacementReturns: Record<string, ReplacementReturnRecord>
  supplierReturns: Record<string, SupplierReturnRecord>
  supplierDocuments: Record<string, SupplierDocumentRecord>
  supplierProductTerms: Record<string, SupplierProductTermRecord>
  bankAccounts: Record<string, BankAccountRecord>
  supplierPayments: Record<string, SupplierPaymentRecord>
  orderRequests: Record<string, OrderRequestRecord>
  purchaseRequests: Record<string, PurchaseRequestRecord>
  stockTransfers: Record<string, StockTransferRecord>
  stockAdjustments: Record<string, StockAdjustmentRecord>
  changeRequests: Record<string, ChangeRequestRecord>
  auditLog: Record<string, AuditEntryRecord>
  /** Attendance by day (`YYYY-MM-DD`), then by employee id. */
  attendance: Record<string, Record<string, AttendanceMark>>
  couriers: Record<string, CourierRecord>
  damageProducts: Record<string, DamageProductRecord>
  leads: Record<string, LeadRecord>
  investors: Record<string, InvestorRecord>
  employees: Record<string, EmployeeRecord>
  salesTargets: Record<string, SalesTargetRecord>
  salaries: Record<string, SalaryRecord>
  employeeAdvances: Record<string, EmployeeAdvanceRecord>
  commissionAuthorizations: Record<string, CommissionAuthorizationRecord>
  advanceRequests: Record<string, AdvanceRequestRecord>
  batteryReports: Record<string, BatteryReportRecord>
  businesses: Record<string, BusinessRecord>
  businessEntries: Record<string, BusinessEntryRecord>
  settings: SettingsRecord
  meta: {
    seededAt: string
    version: string
  }
}

export type InvestorRecord = {
  id: string
  name: string
  location: string
  mobile: string
  products: string
  amount: number
  note: string
  createdAt: string
  updatedAt: string
}

export type ProductInput = {
  name: string
  category?: string
  brand?: string
  sku: string
  serialNumber?: string
  warrantyMonths?: number
  warehouseId: string
  supplierId?: string
  purchasePrice: number
  sellingPrice: number
  wholesalePrice?: number
  /**
   * A new product's opening stock by warehouse. The product is created with no stock; this is
   * filed as an `opening` stock adjustment that waits for approval. Ignored when editing.
   */
  openingStock?: Array<{ warehouseId: string; quantity: number }>
  minStock: number
  maxStock?: number
  description?: string
  imageUrl?: string
  imagePublicId?: string
}

export type WarehouseInput = {
  name: string
  location: string
}

export type CustomerInput = {
  name: string
  company?: string
  phone: string
  email?: string
  location?: string
  /** What the dealer owed before their orders were recorded here; kept as the "Opening due" ledger line. */
  openingDue?: number
  leadSource?: CustomerRecord['leadSource']
  reminderCustomer?: boolean
  nid?: string
  tradeLicenseNo?: string
  nomineeName?: string
  nomineeNid?: string
  thana?: string
  district?: string
  chequeNumber?: string
  bankName?: string
  branchName?: string
  nidCopyUrl?: string
  nidCopyPublicId?: string
  tradeLicenseCopyUrl?: string
  tradeLicenseCopyPublicId?: string
  passportPhotoUrl?: string
  passportPhotoPublicId?: string
  bankDocumentUrl?: string
  bankDocumentPublicId?: string
  dealerPhotoUrl?: string
  dealerPhotoPublicId?: string
  signatureUrl?: string
  signaturePublicId?: string
  extraPhotos?: Record<string, DocumentPhoto[]>
  zoneId?: string
  creditLimit?: number
  depotId?: string
}

export type SupplierInput = {
  name: string
  company?: string
  phone: string
  email?: string
  location?: string
  supplierType?: SupplierRecord['supplierType']
  country?: string
  lcNumber?: string
  lcStatus?: SupplierRecord['lcStatus']
  productCost?: number
  shippingCost?: number
  customsDuty?: number
  otherCost?: number
  currency?: string
  notes?: string
  suppliedProducts?: string[]
  openingDue?: number
  bankAccountName?: string
  bankAccountNumber?: string
  bankName?: string
  bankBranch?: string
  bankRoutingNumber?: string
  bankSwiftCode?: string
  mobileBankingNumber?: string
  nid?: string
  tradeLicenseNo?: string
  nomineeName?: string
  nomineeNid?: string
  chequeNumber?: string
  supplierPhotoUrl?: string
  supplierPhotoPublicId?: string
  bankDocumentUrl?: string
  bankDocumentPublicId?: string
  nidCopyUrl?: string
  nidCopyPublicId?: string
  tradeLicenseCopyUrl?: string
  tradeLicenseCopyPublicId?: string
  passportPhotoUrl?: string
  passportPhotoPublicId?: string
  signatureUrl?: string
  signaturePublicId?: string
  /** `YYYY-MM-DD`; left out keeps the stored date. */
  supplyStartDate?: string
}

export type PurchaseInput = {
  productId: string
  quantity: number
  unitCost: number
  supplierId: string
  currency: string
  /** The received date; defaults to now. */
  date?: string
  /** The warehouses the quantity goes into; must add up to `quantity`. */
  allocations: Array<{ warehouseId: string; quantity: number }>
}

export type OrderInput = {
  customerId: string
  items: Array<{
    productId: string
    quantity: number
    unitPrice: number
    /** The unit price came from a quantity price; stored on the line so it never changes later. */
    quantityPrice?: boolean
    tierMinQty?: number
    /** The unit price is the product's cash price (cash sales only). */
    cashPrice?: boolean
  }>
  /** Defaults to credit. */
  saleType?: SaleType
  discount?: number
  paid: number
  deliveryDate: string
  billNumber?: string
  orderDate?: string
  paymentDueDate?: string
  dueReference?: OrderRecord['dueReference']
  employeeId?: string
  courierName?: string
}

export type ExpenseInput = {
  category: string
  amount: number
  note?: string
  date?: string
  expenseBy?: string
  documentUrl?: string
  documentPublicId?: string
  taType?: TaType
  taEntries?: TaDailyEntry[]
  employeeId?: string
  daMonth?: string
}

export type InvestorInput = {
  name: string
  location?: string
  mobile: string
  products?: string
  amount: number
  note?: string
}

export type SellerInput = {
  name: string
  phone: string
  location?: string
  notes?: string
}

export type SellerTransactionInput = {
  sellerId: string
  date?: string
  itemsTaken?: string
  takenValue?: number
  cashGiven?: number
  goodsBroughtDescription?: string
  iReceiveAmount?: number
  theyReceiveAmount?: number
}

export type CreditLedgerEntryInput = {
  customerId: string
  date?: string
  particulars: string
  qty?: number
  unitPrice?: number
  debit?: number
  credit?: number
}

export type CourierInput = {
  customerId?: string
  customerName: string
  billNumber?: string
  courierName: string
  productDescription: string
  quantity: number
  codAmount: number
  sentDate?: string
}

export type DamageProductInput = {
  productId?: string
  productName: string
  supplierId?: string
  serialNumber?: string
  quantity: number
  zone: string
  reportedDate?: string
  reason?: string
  notes?: string
}

export type LeadInput = {
  shopName: string
  ownerName: string
  businessType: LeadBusinessType
  address: string
  phone: string
  whatsapp?: string
  extraPhones?: string[]
  extraWhatsapps?: string[]
  bannerPhotoUrl?: string
  bannerPhotoPublicId?: string
  visitingCardUrl?: string
  visitingCardPublicId?: string
  reputation?: string
  potential: LeadPotential
  notes?: string
  zoneId?: string
  area?: string
}

export type TaskInput = {
  title: string
  description: string
  module: TaskRecord['module']
  priority: TaskPriority
  assigneeId: string
  dueDate: string
}

export type UserInput = {
  name: string
  loginId: string
  email: string
  phone: string
  password: string
  roleId: string
  title: string
  zoneIds?: string[]
  areaKeys?: string[]
  reportsTo?: string
  /** Additional roles: an admin's choice applies at once, anyone else's waits for an admin's approval. */
  extraRoleIds?: string[]
}

// ---- Employee Management ----

export type EmploymentStatus = 'active' | 'resigned' | 'terminated'

/** Salary-based staff get a salary plus allowances; commission-based staff are paid commission only. */
export type EmployeeCompensationType = 'salary' | 'commission'

/** A joining form waits as `pending` until an admin sets the pay and approves it. */
export type EmployeeApprovalStatus = 'pending' | 'approved' | 'rejected'

export type EmployeeRecord = {
  id: string
  /** System-generated staff id (e.g. `PIL-EMP-0001`), given when the joining form is approved. */
  employeeCode?: string
  /** When the joining letter was first issued. */
  joiningLetterIssuedAt?: string
  name: string
  address: string
  phone: string
  designation: string
  joiningDate: string
  zoneId: string
  area: string
  fatherName: string
  motherName: string
  dateOfBirth: string
  nid: string
  experience: string
  compensationType: EmployeeCompensationType
  approvalStatus: EmployeeApprovalStatus
  submittedBy: string
  approvedBy: string
  approvedAt: string
  probationMonths: number
  employmentStatus: EmploymentStatus
  baseSalary: number
  taDa: number
  /** Daily allowance paid for each day the employee is marked present. */
  daPerDay: number
  houseRent: number
  mobileBill: number
  monthlyUnitTarget: number
  monthlyAmountTarget: number
  commissionPerUnit: number
  userId?: string
  notes: string
  createdAt: string
  updatedAt: string
}

export type EmployeeInput = {
  name: string
  address?: string
  phone: string
  designation: string
  joiningDate: string
  zoneId?: string
  area?: string
  fatherName?: string
  motherName?: string
  dateOfBirth?: string
  nid?: string
  experience?: string
  compensationType?: EmployeeCompensationType
  probationMonths?: number
  employmentStatus?: EmploymentStatus
  baseSalary?: number
  taDa?: number
  daPerDay?: number
  houseRent?: number
  mobileBill?: number
  monthlyUnitTarget?: number
  monthlyAmountTarget?: number
  commissionPerUnit?: number
  userId?: string
  notes?: string
}

/** The pay an admin sets on a joining form before approving it. */
export type EmployeeApprovalInput = {
  compensationType: EmployeeCompensationType
  baseSalary?: number
  taDa?: number
  daPerDay?: number
  houseRent?: number
  mobileBill?: number
  commissionPerUnit?: number
  /** The employee's own monthly target: pieces, or the sales amount, whichever is reached first. */
  monthlyUnitTarget?: number
  monthlyAmountTarget?: number
  notes?: string
}

// ---- Sales & Target Management ----

export type SalesTargetRecord = {
  id: string
  employeeId: string
  employeeName: string
  month: string
  unitTarget: number
  amountTarget: number
  commissionPerUnit: number
  unitsSold: number
  amountSold: number
  /** Due money the employee collected back from their credit sales; commission is paid in proportion to it. */
  amountCollected?: number
  createdAt: string
  updatedAt: string
}

export type RecordSaleInput = {
  employeeId: string
  month?: string
  units: number
  amount: number
  /** Due money collected from credit sales. */
  collected?: number
  note?: string
}

// ---- Salary & Commission ----

export type SalaryHoldStatus = 'hold' | 'released'
export type SalaryPaymentStatus = 'unpaid' | 'partial' | 'paid'

/** Salary is paid at the start of the next month; commission and the like on the 16th–20th. */
export type SalaryPaymentKind = 'salary' | 'commission'

export type SalaryPaymentEntry = {
  id: string
  /** What the payment was for; payments recorded before the split count as salary. */
  kind?: SalaryPaymentKind
  amount: number
  method: string
  note: string
  paidBy: string
  paidAt: string
}

export type SalaryRecord = {
  id: string
  employeeId: string
  employeeName: string
  month: string
  baseSalary: number
  commissionPerUnit: number
  unitsSold: number
  /** Commission payable: earned commission scaled by the share of sales collected, 0 when not eligible. */
  commissionAmount: number
  /** Units × commission per unit, before the collection and target rules. */
  commissionEarned?: number
  amountCollected?: number
  achievementPercent: number
  /** `hold`: commission withheld because the target was below 80% and the owner did not authorize it. */
  holdStatus: SalaryHoldStatus
  /** The owner authorized commission although the target was not reached. */
  ownerAuthorized?: boolean
  /** Advances taken during the month, deducted from the pay. */
  advanceAmount?: number
  grossPayable: number
  paidAmount: number
  dueAmount: number
  paymentStatus: SalaryPaymentStatus
  payments: SalaryPaymentEntry[]
  createdAt: string
  updatedAt: string
}

export type SalaryPaymentInput = {
  employeeId: string
  month: string
  kind?: SalaryPaymentKind
  amount: number
  method?: string
  note?: string
}

/** Money an employee takes before the month is over; it is deducted from that month's pay. */
export type EmployeeAdvanceRecord = {
  id: string
  employeeId: string
  employeeName: string
  /** Payroll month (`YYYY-MM`) the advance is deducted from. */
  month: string
  date: string
  amount: number
  method: string
  note: string
  givenById: string
  givenByName: string
  createdAt: string
}

/**
 * An employee's request for money ahead of payday in an emergency. The office approves an
 * amount (it may be less than asked); the approved amount is then given as an advance and
 * comes off that month's pay.
 */
export type AdvanceRequestRecord = {
  id: string
  employeeId: string
  employeeName: string
  amount: number
  reason: string
  status: DepositStatus
  approvedAmount?: number
  /** The advance the approval created. */
  advanceId?: string
  method?: string
  reviewNote?: string
  submittedById: string
  submittedByName: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

export type AdvanceRequestInput = {
  employeeId: string
  amount: number
  reason: string
}

export type EmployeeAdvanceInput = {
  employeeId: string
  date: string
  amount: number
  method?: string
  note?: string
}

export type CommissionAuthorizationStatus = 'pending' | 'approved' | 'rejected'

/**
 * A request for the owner to allow commission for a month in which the employee missed the
 * 80% target. Once the owner approves it the month's commission is paid, marked "Authorized by owner".
 */
export type CommissionAuthorizationRecord = {
  id: string
  employeeId: string
  employeeName: string
  month: string
  reason: string
  /** Target achievement when the request was made. */
  achievementPercent: number
  status: CommissionAuthorizationStatus
  requestedById: string
  requestedByName: string
  requestedAt: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  reviewNote?: string
}

export type CommissionAuthorizationInput = {
  employeeId: string
  month: string
  reason: string
}

/** Who a portal login belongs to: a dealer (customer) or a supplier. */
export type PortalPartyKind = 'customer' | 'supplier'

/**
 * A dealer's or supplier's own login to the portal. Kept outside `erp` (which every staff
 * account can read) and only read or written by the server, so a dealer can never reach
 * anyone else's records.
 */
export type PortalAccountRecord = {
  id: string
  partyKind: PortalPartyKind
  partyId: string
  /** Name of the dealer or supplier when the login was made, for lists. */
  name: string
  email: string
  phone: string
  status: 'active' | 'inactive'
  createdAt: string
  createdById: string
  createdByName: string
  lastLoginAt?: string
  loginCount?: number
  passwordChangedAt?: string
  /** The account's own id when they changed it themselves, otherwise the staff member who set it. */
  passwordChangedBy?: string
}

/** `transaction` is the automatic bank-style alert sent when a new row lands on the sheet. */
export type PortalMessageKind = 'transaction' | 'payment_reminder' | 'statement' | 'notice'

/** What happened when the message was also sent on WhatsApp. */
export type PortalDeliveryStatus = 'sent' | 'failed' | 'not_configured' | 'no_phone'

/** A message to a dealer or supplier, shown in their portal inbox and sent on WhatsApp. */
export type PortalMessageRecord = {
  id: string
  kind: PortalMessageKind
  title: string
  body: string
  /** Statement image (JPG) sent with the message. */
  imageUrl?: string
  read: boolean
  whatsapp: PortalDeliveryStatus
  whatsappError?: string
  createdAt: string
  createdByName: string
}

/** The office sends a dealer or supplier a payment reminder, a statement image, or a notice. */
export type PortalNoticeInput = {
  partyKind: PortalPartyKind
  partyId: string
  kind: Exclude<PortalMessageKind, 'transaction'>
  message?: string
  /** Payment reminder only: the full message as the office edited it, sent instead of the default text. */
  customBody?: string
  imageUrl?: string
}

/** A newly added sheet row the party gets an alert about. */
export type PortalTransactionKind = 'order' | 'ledger_entry' | 'purchase' | 'supplier_payment'

/** Physical state of a checked battery. */
export type BatteryCondition = 'good' | 'bulged' | 'cracked' | 'leaking' | 'terminal_damaged' | 'burnt'

/** What the check found wrong, if anything. */
export type BatteryFault =
  | 'none'
  | 'discharged'
  | 'weak_cell'
  | 'dead_cell'
  | 'short_circuit'
  | 'sulphation'
  | 'overcharged'
  | 'physical_damage'
  | 'manufacturing_defect'

/** What the company does with the battery after the check. */
export type BatteryVerdict = 'recharge_return' | 'repair' | 'replace' | 'not_covered'

/**
 * The bench report filled after a returned or complained battery is tested: who it came from,
 * its warranty standing, the readings, what is wrong, and the decision.
 */
/**
 * Where the checked battery came from. `dealer`: a dealer's returned or complained battery.
 * `company`: a battery the supplying company (supplier) gave back as a return or replacement.
 */
export type BatterySource = 'dealer' | 'company'

export type BatteryReportRecord = {
  id: string
  /** System-generated report number (`BCR-0001`). */
  reportNo: string
  checkDate: string
  /** Missing on older reports, which all came from dealers. */
  source?: BatterySource
  /** The company (supplier) that supplied the product and sent this battery back. Set when `source` is `company`. */
  supplierId?: string
  supplierName?: string
  /** The `received` line on the company's product return sheet this battery came in on. */
  supplierReturnId?: string
  /** Empty for a company battery that is not tied to a dealer. */
  customerId: string
  customerName: string
  endCustomerName: string
  endCustomerPhone: string
  productId: string
  productName: string
  serialNumber: string
  /** Sale / guarantee start date, to work out the warranty. */
  saleDate: string
  warrantyMonths: number
  /** Complaint or replacement this check belongs to. */
  complaintId?: string
  replacementId?: string
  ratedVoltage: number
  ratedCapacityAh: number
  openCircuitVoltage: number
  loadVoltage: number
  /** Cold-cranking amps measured by the tester, when one is used. */
  measuredCca: number
  ratedCca: number
  internalResistance: number
  specificGravity: string
  /** Voltage after a full charge, when it was recharged on the bench. */
  afterChargeVoltage: number
  condition: BatteryCondition[]
  fault: BatteryFault
  verdict: BatteryVerdict
  remarks: string
  checkedById: string
  checkedByName: string
  createdAt: string
  updatedAt: string
}

export type BatteryReportInput = Omit<
  BatteryReportRecord,
  'id' | 'reportNo' | 'customerName' | 'supplierName' | 'productName' | 'warrantyMonths' | 'checkedById' | 'checkedByName' | 'createdAt' | 'updatedAt'
>

/** A sub business the company runs, with its own books apart from the main trade. */
export type BusinessRecord = {
  id: string
  name: string
  description: string
  /** Cash and stock the business started with. */
  openingCash: number
  openingStockValue: number
  createdAt: string
  updatedAt: string
}

export type BusinessInput = {
  name: string
  description?: string
  openingCash?: number
  openingStockValue?: number
}

/**
 * One line of a sub business's books. Each kind moves the balance sheet its own way:
 * - capital: owner puts cash in (cash +)
 * - stock_purchase: goods bought (stock +, cash − what was paid)
 * - sale: goods sold (cash + amount received, stock − their cost)
 * - deposit: money received from clients (cash +)
 * - payment: money paid to suppliers or others (cash −)
 * - expense: running costs (cash −)
 * - withdrawal: owner takes cash out (cash −)
 * - stock_adjustment: stock value corrected, e.g. damage (stock ±)
 */
export type BusinessEntryKind = 'capital' | 'stock_purchase' | 'sale' | 'deposit' | 'payment' | 'expense' | 'withdrawal' | 'stock_adjustment'

export type BusinessEntryRecord = {
  id: string
  businessId: string
  businessName: string
  kind: BusinessEntryKind
  date: string
  /** Cash in or out (for stock_adjustment: the stock value change, negative to reduce). */
  amount: number
  /** Stock value moved: goods bought (stock_purchase) or the cost of goods sold (sale). */
  stockValue: number
  party: string
  particulars: string
  status: DepositStatus
  submittedById: string
  submittedByName: string
  reviewedById?: string
  reviewedByName?: string
  reviewedAt?: string
  createdAt: string
  updatedAt: string
}

export type BusinessEntryInput = {
  businessId: string
  kind: BusinessEntryKind
  date: string
  amount: number
  stockValue?: number
  party?: string
  particulars: string
}
