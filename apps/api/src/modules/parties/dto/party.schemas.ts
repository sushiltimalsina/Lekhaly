import { z } from "zod";

const isValidInternationalPhone = (value: string) => /^\+[1-9]\d{6,14}$/.test(value.replace(/[\s().-]/g, ""));

const isValidWebsite = (value: string) => {
  if (value.length > 2048 || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".");
  } catch {
    return false;
  }
};

const isValidPartyAddress = (value: string) =>
  /^[\p{Script=Devanagari}\p{Script=Latin}\p{N}\s.,;:!?'’"()\-/#&+]*$/u.test(value);

const PartyCreationOpeningBalanceSchema = z.object({
  currency: z.string().trim().regex(/^[A-Z]{3}$/).optional(),
  exchangeRate: z.number().finite().positive().max(999999999999.99999999).default(1),
  receivableAccountId: z.string().uuid().optional(),
  payableAccountId: z.string().uuid().optional(),
  customerAdvanceAccountId: z.string().uuid().optional(),
  supplierAdvanceAccountId: z.string().uuid().optional(),
  receivableAmount: z.number().finite().nonnegative().default(0),
  payableAmount: z.number().finite().nonnegative().default(0),
  customerAdvanceAmount: z.number().finite().nonnegative().default(0),
  supplierAdvanceAmount: z.number().finite().nonnegative().default(0)
}).refine((value) =>
  value.receivableAmount > 0 ||
  value.payableAmount > 0 ||
  value.customerAdvanceAmount > 0 ||
  value.supplierAdvanceAmount > 0,
{
  message: "Enter at least one opening balance amount.",
  path: ["receivableAmount"]
});

export const CreatePartySchema = z.object({
  type: z.enum(["customer", "supplier", "both"]).default("customer"),
  name: z.string().trim().min(2).max(120),
  email: z.string().max(254).email().refine((value) => !/\s/.test(value), "Email address cannot contain spaces.").optional(),
  phone: z.string().trim().max(40).refine((value) => !value || isValidInternationalPhone(value), "Enter a valid phone number with its country calling code.").optional(),
  mobileNumber: z.string().trim().max(40).refine((value) => !value || isValidInternationalPhone(value), "Enter a valid mobile number with its country calling code.").optional(),
  address: z.string().trim().max(500).refine(isValidPartyAddress, "Address can contain Nepali or English letters, numbers, spaces, and normal punctuation.").optional(),
  website: z.string().trim().max(2048).optional()
    .transform((value) => value ? (/^https?:\/\//i.test(value) ? value : `https://${value}`) : value)
    .refine((value) => !value || isValidWebsite(value), "Enter a valid domain or HTTP/HTTPS website URL (maximum 2,048 characters)."),
  panNumber: z.string().trim().max(40).optional(),
  vatNumber: z.string().trim().max(40).optional(),
  registrationReference: z.string().trim().max(80).optional(),
  foreignRegistrationNumber: z.string().trim().max(80).optional(),
  taxRegistrationStatus: z.enum(["unknown", "vat_registered", "pan_registered", "unregistered_business", "unregistered_individual", "foreign"]).optional(),
  tdsEligible: z.boolean().optional(),
  tdsPayableRuleId: z.string().uuid().optional().nullable(),
  tdsReceivableRuleId: z.string().uuid().optional().nullable(),
  creditDays: z.number().int().min(0).max(3650).optional().nullable(),
  creditLimit: z.number().finite().nonnegative().max(999999999999.99).optional().nullable(),
  relatedPartyType: z.enum([
    "none",
    "parent_company",
    "subsidiary",
    "fellow_subsidiary",
    "associate",
    "joint_venture",
    "key_management",
    "controlling_shareholder",
    "close_family",
    "director_controlled",
    "other"
  ]).optional().nullable(),
  relatedPartyFrom: z.coerce.date().optional().nullable(),
  relatedPartyTo: z.coerce.date().optional().nullable(),
  relatedPartyDetails: z.string().trim().max(1000).optional().nullable(),
  receivableAccountId: z.string().uuid().optional(),
  payableAccountId: z.string().uuid().optional(),
  openingBalance: PartyCreationOpeningBalanceSchema.optional()
});

export const UpdatePartySchema = CreatePartySchema.omit({ openingBalance: true, type: true }).partial().extend({
  type: z.enum(["customer", "supplier", "both"]).optional(),
  isActive: z.boolean().optional()
});

export const ListPartyQuerySchema = z.object({
  type: z.enum(["customer", "supplier", "both"]).optional(),
  isActive: z.coerce.boolean().optional(),
  includeInactive: z.coerce.boolean().optional(),
  q: z.string().trim().max(120).optional(),
  skip: z.coerce.number().int().min(0).optional(),
  take: z.coerce.number().int().min(1).max(1000).optional(),
  includeBalance: z.coerce.boolean().optional(),
  financialPosition: z.enum(["net_debit", "net_credit", "net_zero"]).optional(),
  asOf: z.coerce.date().optional()
});

export const PartyOpeningBalanceSchema = z.object({
  openingDate: z.coerce.date(),
  openingDateBs: z.string().trim().max(20).optional(),
  referenceNo: z.string().trim().min(1).max(100),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).optional(),
  exchangeRate: z.number().finite().positive().max(999999999999.99999999).default(1),
  receivableAccountId: z.string().uuid().optional(),
  payableAccountId: z.string().uuid().optional(),
  customerAdvanceAccountId: z.string().uuid().optional(),
  supplierAdvanceAccountId: z.string().uuid().optional(),
  receivableAmount: z.number().finite().nonnegative().default(0),
  payableAmount: z.number().finite().nonnegative().default(0),
  customerAdvanceAmount: z.number().finite().nonnegative().default(0),
  supplierAdvanceAmount: z.number().finite().nonnegative().default(0)
}).refine((value) =>
  value.receivableAmount > 0 ||
  value.payableAmount > 0 ||
  value.customerAdvanceAmount > 0 ||
  value.supplierAdvanceAmount > 0,
{
  message: "Enter at least one opening balance amount.",
  path: ["receivableAmount"]
});

export const PartyAgingQuerySchema = z.object({
  asOf: z.coerce.date().optional()
});

export const PartyOpeningBalanceDetailsSchema = z.object({
  details: z.array(z.object({
    accountId: z.string().uuid(),
    referenceNo: z.string().trim().min(1).max(100),
    documentDate: z.coerce.date(),
    dueDate: z.coerce.date(),
    amount: z.number().finite().positive().max(999999999999.99)
      .refine((amount) => /^\d+(?:\.\d{1,2})?$/.test(String(amount)), {
        message: "Use no more than two decimal places."
      })
  }).refine((detail) => detail.dueDate >= detail.documentDate, {
    message: "Due date must be on or after document date.",
    path: ["dueDate"]
  })).min(1).max(500)
});
