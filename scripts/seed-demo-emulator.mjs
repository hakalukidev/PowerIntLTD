/**
 * Fills the Firebase emulators with DUMMY data for checking the client-feedback features
 * (Suppliers, Dealers CRM, complaints → replacements → returns, leads, finance, ...).
 * Nothing here is real: every name starts with "Demo" or uses 0170000xxxx phone numbers.
 *
 * It starts from the app's own sample data (src/lib/erp/defaultData.ts) and adds battery-style
 * dummy records for every section. Like seed-emulator.mjs it refuses to run against anything but
 * local emulators with a `demo-` project id, so it can never touch the live database.
 *
 * Usage (emulators running):
 *   node --env-file=.env.test scripts/seed-demo-emulator.mjs
 * Or the whole flow (emulators + seed + Playwright):
 *   node --env-file=.env.test scripts/e2e-demo.mjs [playwright args]
 */

import path from 'node:path'

import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getDatabase } from 'firebase-admin/database'
import { createJiti } from 'jiti'

const LOOPBACK = /^(127\.0\.0\.1|localhost):\d+$/
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? ''
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? ''
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? ''
const databaseURL = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? ''

if (!LOOPBACK.test(authHost) || !LOOPBACK.test(databaseHost) || !projectId.startsWith('demo-') || !/^http:\/\/(127\.0\.0\.1|localhost):/.test(databaseURL)) {
  console.error('Refusing to seed: this script only writes to local emulators with a demo- project (load .env.test).')
  process.exit(1)
}

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const jiti = createJiti(`${REPO}/`, { alias: { '@': `${REPO}/src` } })
const { createDefaultERPData } = await jiti.import('./src/lib/erp/defaultData.ts')

const erp = createDefaultERPData()

// ---------------------------------------------------------------------------------------------
// Helpers
const DAY = 86_400_000
const iso = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString()
const day = (daysAgo) => iso(daysAgo).slice(0, 10)
const ADMIN = { submittedById: 'u_admin', submittedByName: 'Robin' }
const approved = (daysAgo) => ({ ...ADMIN, status: 'approved', reviewedById: 'u_admin', reviewedByName: 'Robin', reviewedAt: iso(daysAgo) })
const twoStageApproved = (daysAgo) => ({ ...approved(daysAgo), authorizedById: 'u_admin', authorizedByName: 'Robin', authorizedAt: iso(daysAgo) })
const pending = () => ({ ...ADMIN, status: 'pending' })
const line = (productId, quantity, extra = {}) => ({ productId, productName: erp.products[productId]?.name ?? productId, quantity, ...extra })

// ---------------------------------------------------------------------------------------------
// Zones and sub-zones (Central Management, Leads search by zone / area)
erp.zones = {
  zone_demo_barishal: {
    id: 'zone_demo_barishal',
    name: 'Demo Barishal',
    thanas: [
      { district: 'Barishal', thana: 'Kashipur' },
      { district: 'Barishal', thana: 'Nathullabad' },
    ],
    districts: [],
    managerIds: ['u_admin'],
    createdAt: iso(90),
    updatedAt: iso(90),
  },
  zone_demo_bhola: {
    id: 'zone_demo_bhola',
    name: 'Demo Bhola',
    thanas: [
      { district: 'Bhola', thana: 'Vola Sadar' },
      { district: 'Bhola', thana: 'Charfasson' },
    ],
    districts: [],
    managerIds: ['u_admin'],
    createdAt: iso(90),
    updatedAt: iso(90),
  },
}

// ---------------------------------------------------------------------------------------------
// Products: batteries
const product = (id, name, purchasePrice, sellingPrice, stockQty, supplierId) => ({
  id,
  name,
  category: 'Battery',
  brand: 'Demo Power',
  sku: id.toUpperCase(),
  serialNumber: '',
  warrantyMonths: 12,
  warehouseId: 'wh_dhaka',
  supplierId,
  purchasePrice,
  sellingPrice,
  wholesalePrice: sellingPrice - 500,
  stockQty,
  stockByWarehouse: { wh_dhaka: stockQty },
  minStock: 5,
  maxStock: 200,
  status: 'active',
  description: 'Dummy battery for testing.',
  createdAt: iso(120),
  updatedAt: iso(2),
})
Object.assign(erp.products, {
  prd_demo_akplus: product('prd_demo_akplus', 'Demo AK Power Plus 12V', 6500, 8200, 60, 'sup_demo_eilong'),
  prd_demo_mileage: product('prd_demo_mileage', 'Demo Mileage King 100Ah', 9800, 12500, 35, 'sup_demo_eilong'),
  prd_demo_ips: product('prd_demo_ips', 'Demo IPS Tubular 150Ah', 14200, 17800, 20, 'sup_demo_volta'),
})

// ---------------------------------------------------------------------------------------------
// Suppliers (Suppliers & Imports + Suppliers CRM)
const BLANK_SUPPLIER = { ...Object.values(erp.suppliers)[0] }
const supplier = (id, fields) => ({
  ...BLANK_SUPPLIER,
  suppliedProducts: [],
  productCost: 0,
  shippingCost: 0,
  customsDuty: 0,
  otherCost: 0,
  lcNumber: '',
  lcStatus: 'not-required',
  notes: '',
  openingDue: 0,
  createdAt: iso(200),
  updatedAt: iso(3),
  id,
  ...fields,
})
Object.assign(erp.suppliers, {
  sup_demo_eilong: supplier('sup_demo_eilong', {
    name: 'Demo Eilong Battery Factory',
    company: 'Demo Chauneng BD Ltd.',
    phone: '01700000101',
    email: 'demo-eilong@example.com',
    location: 'Gazipur',
    country: 'Bangladesh',
    supplierType: 'local',
    suppliedProducts: ['Demo AK Power Plus 12V', 'Demo Mileage King 100Ah'],
    openingDue: 50000,
    bankName: 'Demo Bank',
    bankBranch: 'Gazipur',
    bankAccountNumber: '0000111122',
    supplyStartDate: day(180),
  }),
  sup_demo_volta: supplier('sup_demo_volta', {
    name: 'Demo Volta Imports',
    company: 'Demo Volta Trading Co.',
    phone: '01700000102',
    email: 'demo-volta@example.com',
    location: 'Shenzhen',
    country: 'China',
    supplierType: 'foreign',
    lcNumber: 'LC-DEMO-0001',
    lcStatus: 'opened',
    productCost: 284000,
    shippingCost: 30000,
    customsDuty: 21000,
    otherCost: 5000,
    suppliedProducts: ['Demo IPS Tubular 150Ah'],
    supplyStartDate: day(95),
  }),
})

// Purchases: what we bought from each supplier.
const purchase = (id, productId, supplierId, quantity, unitCost, daysAgo) => ({
  id,
  productId,
  productName: erp.products[productId].name,
  supplierId,
  supplierName: erp.suppliers[supplierId].name,
  quantity,
  unitCost,
  currency: 'BDT',
  total: quantity * unitCost,
  status: 'received',
  warehouseId: 'wh_dhaka',
  createdAt: iso(daysAgo),
})
Object.assign(erp.purchases, {
  pur_demo_1: purchase('pur_demo_1', 'prd_demo_akplus', 'sup_demo_eilong', 40, 6500, 60), // 260,000
  pur_demo_2: purchase('pur_demo_2', 'prd_demo_mileage', 'sup_demo_eilong', 20, 9800, 30), // 196,000
  pur_demo_3: purchase('pur_demo_3', 'prd_demo_ips', 'sup_demo_volta', 20, 14200, 20), // 284,000
})

// Per-product supply terms (Suppliers CRM details table: join date, supply value, notes).
erp.supplierProductTerms = {
  spt_demo_1: {
    id: 'spt_demo_1',
    supplierId: 'sup_demo_eilong',
    productId: 'prd_demo_akplus',
    productName: 'Demo AK Power Plus 12V',
    startDate: day(180),
    supplyValue: 650000,
    notes: 'Demo: 100 pcs promised for the year',
    updatedById: 'u_admin',
    updatedByName: 'Robin',
    createdAt: iso(180),
    updatedAt: iso(180),
  },
  spt_demo_2: {
    id: 'spt_demo_2',
    supplierId: 'sup_demo_eilong',
    productId: 'prd_demo_mileage',
    productName: 'Demo Mileage King 100Ah',
    startDate: day(45),
    supplyValue: 490000,
    notes: 'Demo: monthly 10 pcs',
    updatedById: 'u_admin',
    updatedByName: 'Robin',
    createdAt: iso(45),
    updatedAt: iso(45),
  },
}

// Supplier payments: bank, cash and goods, all approved, plus one goods payment waiting for approval.
const payment = (id, fields, daysAgo, review = twoStageApproved(daysAgo)) => ({
  id,
  supplierId: 'sup_demo_eilong',
  supplierName: 'Demo Eilong Battery Factory',
  date: day(daysAgo),
  fromAccountId: '',
  fromLabel: '',
  toAccountId: '',
  toLabel: '',
  sendingType: '',
  cashReceiver: '',
  proofUrl: '',
  proofPublicId: '',
  note: '',
  createdAt: iso(daysAgo),
  updatedAt: iso(daysAgo),
  ...review,
  ...fields,
})
erp.supplierPayments = {
  spay_demo_bank: payment('spay_demo_bank', { method: 'bank', fromLabel: 'Demo UCB', toLabel: 'Demo Bank', sendingType: 'BEFTN', amount: 150000, purpose: 'Demo: advance for AK Power Plus' }, 50),
  spay_demo_cash: payment('spay_demo_cash', { method: 'cash', cashReceiver: 'Demo Karim', amount: 60000, purpose: 'Demo: cash payment' }, 25),
  spay_demo_goods: payment(
    'spay_demo_goods',
    {
      method: 'goods',
      amount: 19600,
      purpose: 'Demo: paid with 2 Mileage King',
      goodsProductId: 'prd_demo_mileage',
      goodsProductName: 'Demo Mileage King 100Ah',
      goodsQuantity: 2,
      goodsUnitPrice: 9800,
      deliveryAddress: 'Demo factory gate, Gazipur',
      receiverPhone: '01700000101',
    },
    10
  ),
  spay_demo_goods_pending: payment(
    'spay_demo_goods_pending',
    {
      method: 'goods',
      amount: 13000,
      purpose: 'Demo: goods payment waiting for approval',
      goodsProductId: 'prd_demo_akplus',
      goodsProductName: 'Demo AK Power Plus 12V',
      goodsQuantity: 2,
      goodsUnitPrice: 6500,
      goodsWarehouseId: 'wh_dhaka',
      goodsWarehouseName: 'Dhaka Main Warehouse',
      deliveryAddress: 'Demo factory gate, Gazipur',
      receiverPhone: '01700000101',
    },
    1,
    pending()
  ),
}

// Supplier return sheet: 5 faulty pieces sent back, 3 replacements received (2 still due).
const supplierReturn = (id, direction, productId, quantity, daysAgo, extra = {}) => ({
  id,
  supplierId: 'sup_demo_eilong',
  supplierName: 'Demo Eilong Battery Factory',
  direction,
  productId,
  productName: erp.products[productId].name,
  quantity,
  date: day(daysAgo),
  note: '',
  createdById: 'u_admin',
  createdByName: 'Robin',
  createdAt: iso(daysAgo),
  updatedAt: iso(daysAgo),
  ...extra,
})
erp.supplierReturns = {
  sret_demo_1: supplierReturn('sret_demo_1', 'sent', 'prd_demo_akplus', 5, 15, { problem: 'Demo: cells dead on arrival', courierName: 'Sundarban Courier Service', damageProductId: 'dmg_demo_1' }),
  sret_demo_2: supplierReturn('sret_demo_2', 'received', 'prd_demo_akplus', 3, 5, { solution: 'Demo: 3 replaced, 2 to follow', damageProductId: 'dmg_demo_1' }),
}

// Damage report linked to the supplier sheet above, and one not linked yet.
Object.assign(erp.damageProducts, {
  dmg_demo_1: {
    id: 'dmg_demo_1',
    productId: 'prd_demo_akplus',
    productName: 'Demo AK Power Plus 12V',
    supplierId: 'sup_demo_eilong',
    supplierName: 'Demo Eilong Battery Factory',
    quantity: 5,
    zone: 'Demo Barishal',
    reportedDate: day(18),
    sentDate: day(16),
    receivedDate: day(15),
    reason: 'Demo: dead cells found on unboxing',
    notes: '',
    status: 'received',
    createdAt: iso(18),
    updatedAt: iso(15),
  },
  dmg_demo_2: {
    id: 'dmg_demo_2',
    productId: 'prd_demo_ips',
    productName: 'Demo IPS Tubular 150Ah',
    supplierId: 'sup_demo_volta',
    supplierName: 'Demo Volta Imports',
    quantity: 1,
    zone: 'Demo Bhola',
    reportedDate: day(3),
    reason: 'Demo: cracked case in transit',
    notes: '',
    status: 'pending',
    createdAt: iso(3),
    updatedAt: iso(3),
  },
})

// ---------------------------------------------------------------------------------------------
// Dealers (Dealers CRM)
const BLANK_CUSTOMER = { ...Object.values(erp.customers)[0] }
const dealer = (id, fields) => ({ ...BLANK_CUSTOMER, email: '', due: 0, createdAt: iso(150), updatedAt: iso(2), id, ...fields })
Object.assign(erp.customers, {
  cus_demo_barakah: dealer('cus_demo_barakah', {
    name: 'Demo Al-Barakah Battery House',
    company: 'Md. Demo Kawser',
    phone: '01700000201',
    location: 'Kashipur Bazar, Barishal, near the big mosque, opposite the demo bus stand, second floor shop 12',
    district: 'Barishal',
    thana: 'Kashipur',
    zoneId: 'zone_demo_barishal',
    due: 61000, // 132,000 billed - 71,000 debit
  }),
  cus_demo_joshim: dealer('cus_demo_joshim', {
    name: 'Demo Joshim Store',
    company: 'Demo Joshim Uddin',
    phone: '01700000202',
    location: 'Ukil para, Vola Sadar, Vola',
    district: 'Bhola',
    thana: 'Vola Sadar',
    zoneId: 'zone_demo_bhola',
    due: 12500,
  }),
})

const order = (id, bill, customerId, productId, quantity, paid, daysAgo) => {
  const unitPrice = erp.products[productId].sellingPrice
  const total = unitPrice * quantity
  return {
    id,
    billNumber: bill,
    customerId,
    customerName: erp.customers[customerId].name,
    salesPersonId: 'u_admin',
    salesPersonName: 'Robin',
    status: 'delivered',
    paymentStatus: paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
    total,
    paid,
    due: total - paid,
    deliveryDate: day(daysAgo),
    paymentDueDate: day(daysAgo - 30),
    dueReference: total - paid > 0 ? 'owner' : '',
    createdAt: iso(daysAgo),
    items: [{ productId, productName: erp.products[productId].name, quantity, unitPrice, purchasePrice: erp.products[productId].purchasePrice }],
  }
}
Object.assign(erp.orders, {
  ord_demo_1: order('ord_demo_1', 'INV-DEMO-1', 'cus_demo_barakah', 'prd_demo_akplus', 10, 40000, 40), // 82,000 / 42,000 credit
  ord_demo_2: order('ord_demo_2', 'INV-DEMO-2', 'cus_demo_barakah', 'prd_demo_mileage', 4, 21000, 12), // 50,000 / 29,000 credit
  ord_demo_3: order('ord_demo_3', 'INV-DEMO-3', 'cus_demo_joshim', 'prd_demo_mileage', 1, 0, 6), // 12,500 credit
})
erp.creditLedgerEntries = {
  cle_demo_pay: {
    id: 'cle_demo_pay',
    customerId: 'cus_demo_barakah',
    customerName: 'Demo Al-Barakah Battery House',
    date: day(5),
    particulars: 'Demo: cash received',
    qty: 0,
    unitPrice: 0,
    debit: 10000,
    credit: 0,
    createdAt: iso(5),
  },
}

// ---------------------------------------------------------------------------------------------
// Complaint → Replacement → Replacement Return chain
erp.complaints = {
  cmp_demo_1: {
    id: 'cmp_demo_1',
    complaintType: 'replacement',
    items: [line('prd_demo_akplus', 2, { serialNumber: 'DEMO-SN-001' }), line('prd_demo_mileage', 1, { serialNumber: 'DEMO-SN-002' })],
    customerId: 'cus_demo_barakah',
    customerName: 'Demo Al-Barakah Battery House',
    productId: 'prd_demo_akplus',
    productName: 'Demo AK Power Plus 12V',
    guaranteeDate: day(-200),
    serialNumber: 'DEMO-SN-001',
    problem: 'Demo: battery not holding charge',
    endCustomerName: 'Demo Customer Rahim',
    endCustomerPhone: '01700000301',
    endCustomerAddress: 'Demo village, Barishal',
    replacementId: 'rep_demo_1',
    replacementStatus: 'approved',
    preReplacement: true,
    createdAt: iso(20),
    updatedAt: iso(19),
    ...approved(19),
  },
  cmp_demo_2: {
    id: 'cmp_demo_2',
    complaintType: 'replacement',
    items: [line('prd_demo_mileage', 1, { serialNumber: 'DEMO-SN-010' })],
    customerId: 'cus_demo_joshim',
    customerName: 'Demo Joshim Store',
    productId: 'prd_demo_mileage',
    productName: 'Demo Mileage King 100Ah',
    guaranteeDate: '',
    serialNumber: 'DEMO-SN-010',
    problem: 'Demo: swollen case',
    endCustomerName: 'Demo Customer Karim',
    endCustomerPhone: '01700000302',
    endCustomerAddress: '',
    source: 'portal',
    createdAt: iso(2),
    updatedAt: iso(2),
    ...pending(),
  },
}
erp.replacements = {
  rep_demo_1: {
    id: 'rep_demo_1',
    items: [line('prd_demo_akplus', 2, { serialNumber: 'DEMO-SN-001' }), line('prd_demo_mileage', 1, { serialNumber: 'DEMO-SN-002' })],
    customerId: 'cus_demo_barakah',
    customerName: 'Demo Al-Barakah Battery House',
    productId: 'prd_demo_akplus',
    productName: 'Demo AK Power Plus 12V',
    guaranteeDate: '',
    serialNumber: 'DEMO-SN-001',
    problem: 'Demo: battery not holding charge',
    solution: 'Demo: new batteries sent before the faulty ones came back',
    note: 'Demo pre-replacement',
    quantity: 3,
    courierName: 'Sundarban Courier Service',
    complaintId: 'cmp_demo_1',
    preReplacement: true,
    returnComments: {
      prd_demo_mileage: { text: 'Demo: dealer will send next week', byId: 'u_admin', byName: 'Robin', at: iso(4) },
    },
    createdAt: iso(19),
    updatedAt: iso(19),
    ...approved(19),
  },
}
erp.replacementReturns = {
  rret_demo_1: {
    id: 'rret_demo_1',
    replacementId: 'rep_demo_1',
    items: [line('prd_demo_akplus', 2, { replacementId: 'rep_demo_1' })],
    customerId: 'cus_demo_barakah',
    customerName: 'Demo Al-Barakah Battery House',
    productId: 'prd_demo_akplus',
    productName: 'Demo AK Power Plus 12V',
    date: day(8),
    note: 'Demo: 2 of 3 faulty pieces came back',
    quantity: 2,
    courierName: 'Raj Courier Service',
    createdAt: iso(8),
    updatedAt: iso(7),
    ...approved(7),
  },
}

// ---------------------------------------------------------------------------------------------
// Comments, leads, expenses, couriers, battery report
erp.comments = {
  cmt_demo_1: {
    id: 'cmt_demo_1',
    commentNo: 'CM-0001',
    customerId: 'cus_demo_barakah',
    customerName: 'Demo Al-Barakah Battery House',
    subject: 'Demo: payment behaviour',
    comment: 'Demo: pays on time, wants 30 days credit.',
    createdAt: iso(4),
    updatedAt: iso(3),
    ...approved(3),
  },
  cmt_demo_2: {
    id: 'cmt_demo_2',
    commentNo: 'CM-0002',
    customerId: 'cus_demo_joshim',
    customerName: 'Demo Joshim Store',
    subject: 'Demo: waiting for authorization',
    comment: 'Demo: asked for a display rack.',
    createdAt: iso(1),
    updatedAt: iso(1),
    ...pending(),
  },
}
const lead = (id, fields) => ({
  businessType: 'retailer',
  bannerPhotoUrl: '',
  bannerPhotoPublicId: '',
  visitingCardUrl: '',
  visitingCardPublicId: '',
  reputation: '',
  potential: 'medium',
  notes: '',
  createdById: 'u_admin',
  createdByName: 'Robin',
  createdAt: iso(10),
  updatedAt: iso(10),
  id,
  ...fields,
})
erp.leads = {
  lead_demo_1: lead('lead_demo_1', {
    shopName: 'Demo Nathullabad Auto Battery',
    ownerName: 'Demo Selim',
    address: 'Nathullabad bus terminal, Barishal',
    phone: '01700000401',
    whatsapp: '01700000401',
    extraPhones: ['01700000402'],
    extraWhatsapps: ['01700000403'],
    zoneId: 'zone_demo_barishal',
    area: 'Nathullabad',
    potential: 'high',
    notes: 'Monthly Sales: about 40 batteries\nComplaints: late delivery from current supplier\nHis Demands: 30 days credit\nOur Plus Points: 12 month warranty',
    status: 'approved',
    reviewedById: 'u_admin',
    reviewedByName: 'Robin',
    reviewedAt: iso(9),
  }),
  lead_demo_2: lead('lead_demo_2', {
    shopName: 'Demo Charfasson Solar Point',
    ownerName: 'Demo Habib',
    address: 'Charfasson main road, Bhola',
    phone: '01700000411',
    whatsapp: '',
    zoneId: 'zone_demo_bhola',
    area: 'Charfasson',
    status: 'pending',
    createdAt: iso(1),
    updatedAt: iso(1),
  }),
}
Object.assign(erp.expenses, {
  exp_demo_rent: { id: 'exp_demo_rent', category: 'Office rent', amount: 25000, note: 'Demo: November rent', date: day(3), createdBy: 'u_admin', createdByName: 'Robin', createdAt: iso(3), ...twoStageApproved(3) },
  exp_demo_fuel: { id: 'exp_demo_fuel', category: 'Transport', amount: 8000, note: 'Demo: delivery van fuel', date: day(5), createdBy: 'u_admin', createdByName: 'Robin', createdAt: iso(5), ...twoStageApproved(5) },
  exp_demo_misc: { id: 'exp_demo_misc', category: 'Demo custom expense', amount: 3500, note: 'Demo: manually added category', date: day(6), createdBy: 'u_admin', createdByName: 'Robin', createdAt: iso(6), ...twoStageApproved(6) },
})
Object.assign(erp.couriers, {
  cour_demo_1: {
    id: 'cour_demo_1',
    customerId: 'cus_demo_barakah',
    customerName: 'Demo Al-Barakah Battery House',
    billNumber: 'INV-DEMO-2',
    courierName: 'Sundarban Courier Service',
    productDescription: '4 x Demo Mileage King 100Ah',
    quantity: 4,
    codAmount: 29000,
    sentDate: day(11),
    status: 'in-transit',
    createdAt: iso(11),
    updatedAt: iso(11),
  },
})

erp.settings = {
  ...erp.settings,
  courierCompanies: ['Sundarban Courier Service', 'Raj Courier Service', 'SA Paribahan', 'Steadfast Courier', 'Pathao Courier'],
}
erp.meta = { ...erp.meta, version: 'demo-feedback-seed' }
// The permission catalog lives in code (its ids contain dots, which RTDB keys cannot).
delete erp.permissions

// ---------------------------------------------------------------------------------------------
// Write, and create the test logins (emulator Auth only)
const app = initializeApp({ projectId, databaseURL })
const db = getDatabase(app)
const auth = getAuth(app)

const logins = [
  { uid: 'u_admin', email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, name: 'Robin' },
]
erp.users.u_admin = { ...erp.users.u_admin, email: logins[0].email }

await db.ref().set({ erp, portal: { accounts: {}, messages: {} }, stockMovements: null, migrations: null })

const cleared = await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' })
if (!cleared.ok) throw new Error(`Could not clear the Auth emulator (${cleared.status}).`)
for (const login of logins) {
  if (!login.email || !login.password) throw new Error('Missing E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD in .env.test.')
  await auth.createUser({ uid: login.uid, email: login.email, password: login.password, displayName: login.name })
}

console.log('Seeded the emulator with dummy feedback data.')
console.log(`  suppliers ${Object.keys(erp.suppliers).length}, dealers ${Object.keys(erp.customers).length}, products ${Object.keys(erp.products).length}`)
console.log(`  login: ${logins[0].email}`)
process.exit(0)
