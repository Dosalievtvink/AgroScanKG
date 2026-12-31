export const roles = [
  "super-admin",
  "organization-admin",
  "agronomist",
  "laboratory-specialist",
  "field-specialist",
  "farmer",
  "accountant",
  "viewer",
] as const;

export type Role = (typeof roles)[number];

export interface Scope {
  organizationId: string;
  role: Role;
  customerId?: string;
  actorId?: string;
}

export interface Organization {
  id: string;
  name: string;
  region: string;
}

export const organizations: readonly Organization[] = [
  { id: "org-chuy", name: "AgroScan Чүй", region: "Чуйская область" },
  { id: "org-osh", name: "AgroScan Ош", region: "Ошская область" },
  {
    id: "org-issyk-kul",
    name: "AgroScan Иссык-Куль",
    region: "Иссык-Кульская область",
  },
];

export const farmTypes = [
  "private",
  "family",
  "cooperative",
  "company",
  "government",
  "research",
] as const;
export const farmStatuses = ["active", "inactive", "archived"] as const;
export const fieldStatuses = [
  "new",
  "scheduled",
  "surveyed",
  "archived",
] as const;
export const customerStatuses = [
  "lead",
  "prospect",
  "active",
  "inactive",
  "archived",
] as const;
export const orderStatuses = [
  "new",
  "awaiting-confirmation",
  "confirmed",
  "field-survey",
  "laboratory-processing",
  "quality-review",
  "report-preparation",
  "ready",
  "delivered",
  "cancelled",
] as const;
export const paymentStatuses = [
  "unpaid",
  "partially-paid",
  "paid",
  "refunded",
] as const;
export const sampleTypes = ["soil", "water", "plant-tissue"] as const;
export const sampleStatuses = [
  "draft",
  "registered",
  "collected",
  "in-transit",
  "received",
  "in-preparation",
  "in-analysis",
  "quality-review",
  "approved",
  "report-generated",
  "delivered",
  "rejected",
  "archived",
] as const;

export type FarmType = (typeof farmTypes)[number];
export type FarmStatus = (typeof farmStatuses)[number];
export type FieldStatus = (typeof fieldStatuses)[number];
export type CustomerStatus = (typeof customerStatuses)[number];
export type OrderStatus = (typeof orderStatuses)[number];
export type PaymentStatus = (typeof paymentStatuses)[number];
export type SampleType = (typeof sampleTypes)[number];
export type SampleStatus = (typeof sampleStatuses)[number];

export type Position = [number, number];
export type FieldBoundary =
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };

export interface RecordMetadata {
  id: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

export interface Customer extends RecordMetadata {
  name: string;
  company?: string;
  category?: string;
  phone?: string;
  email?: string;
  region: string;
  status: CustomerStatus;
  manager?: string;
  lastContactAt?: string;
  notes?: string;
}

export interface Farm extends RecordMetadata {
  name: string;
  customerId: string;
  type: FarmType;
  owner?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  region: string;
  district?: string;
  village?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  areaHa?: number;
  crops?: string[];
  status: FarmStatus;
  manager?: string;
  notes?: string;
}

export interface Field extends RecordMetadata {
  name: string;
  code: string;
  farmId: string;
  areaHa: number;
  region: string;
  district?: string;
  crop: string;
  previousCrop?: string;
  variety?: string;
  sowingDate?: string;
  irrigation?: string;
  soilType?: string;
  elevationM?: number;
  latitude?: number;
  longitude?: number;
  status: FieldStatus;
  agronomist?: string;
  notes?: string;
  boundary?: FieldBoundary;
}

export interface OrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Order extends RecordMetadata {
  code: string;
  customerId: string;
  farmId: string;
  fieldIds: string[];
  items: OrderItem[];
  discount: number;
  currency: "KGS";
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  dueDate?: string;
  completedAt?: string;
  sampleCount: number;
  manager?: string;
  assignee?: string;
  notes?: string;
}

export interface SampleStatusEvent {
  status: SampleStatus;
  at: string;
  role: Role;
}

export interface Sample extends RecordMetadata {
  code: string;
  farmId: string;
  fieldId: string;
  customerId: string;
  orderId?: string;
  type: SampleType;
  status: SampleStatus;
  sampledAt: string;
  receivedAt?: string;
  latitude?: number;
  longitude?: number;
  gpsAccuracyM?: number;
  depthCm?: number;
  method?: string;
  crop?: string;
  responsible?: string;
  labTechnician?: string;
  notes?: string;
  statusHistory?: SampleStatusEvent[];
}

export const measurementQualifiers = [
  "equals",
  "less-than",
  "greater-than",
] as const;
export type MeasurementQualifier = (typeof measurementQualifiers)[number];

export interface MeasurementInput {
  analyte: string;
  value: number;
  unit: string;
  method: string;
  measuredAt: string;
  qualifier?: MeasurementQualifier;
  notes?: string;
}

export interface Measurement extends RecordMetadata, MeasurementInput {
  sampleId: string;
  source?: "manual" | "import";
  importJobId?: string;
  revision?: number;
  operatorRole?: Role;
  operatorId?: string;
  lastEditorRole?: Role;
  lastEditorId?: string;
}

export interface MeasurementImportRow {
  sampleCode: string;
  input: MeasurementInput;
  rowNumber?: number;
}

export interface MeasurementImportJob extends RecordMetadata {
  fileName?: string;
  inserted: number;
  operatorRole: Role;
  operatorId?: string;
}

export interface MeasurementImportResult {
  inserted: number;
  measurements: Measurement[];
  job: MeasurementImportJob;
}

export const qualityDecisions = [
  "checked",
  "approved",
  "returned",
  "rejected",
  "revision-requested",
] as const;
export type QualityDecision = (typeof qualityDecisions)[number];

export interface QualityReviewInput {
  decision: QualityDecision;
  reviewer: string;
  reason?: string;
}

export interface QualityReview extends RecordMetadata, QualityReviewInput {
  sampleId: string;
  sequence: number;
  reviewerRole: Role;
  reviewerId?: string;
  measurements: Measurement[];
}

export type ApprovedReview = Pick<
  QualityReview,
  "id" | "createdAt" | "reviewer" | "reviewerRole" | "reviewerId"
>;

export interface ApprovedSampleResult {
  sample: Sample;
  review: ApprovedReview;
  measurements: Measurement[];
}

export interface FieldReportInput {
  title?: string;
  notes?: string;
  limitations?: string;
}

export interface FieldReport extends RecordMetadata {
  version: number;
  number: string;
  title: string;
  notes?: string;
  limitations?: string;
  demo: true;
  field: Field;
  farm: Farm;
  customerId: string;
  customerName?: string;
  createdByRole: Role;
  createdById?: string;
  samples: ApprovedSampleResult[];
  recommendation?: import("./recommendations").Recommendation;
}

export interface EntityMap {
  customers: Customer;
  farms: Farm;
  fields: Field;
  orders: Order;
  samples: Sample;
}

export type EntityKind = keyof EntityMap;
export type EntityInput<K extends EntityKind> = Omit<
  EntityMap[K],
  keyof RecordMetadata | "statusHistory"
>;
export type WorkspaceData = { [K in EntityKind]: EntityMap[K][] };

export const entityKinds = [
  "customers",
  "farms",
  "fields",
  "orders",
  "samples",
] as const;
