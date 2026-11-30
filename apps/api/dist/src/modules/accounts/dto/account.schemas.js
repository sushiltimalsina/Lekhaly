"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ListAccountQuerySchema = exports.UpdateAccountSchema = exports.CreateAccountSchema = void 0;
const zod_1 = require("zod");
const AccountFields = zod_1.z.object({
    code: zod_1.z.string().trim().min(2).max(16).optional(),
    name: zod_1.z.string().trim().min(2).max(120),
    type: zod_1.z.enum(["asset", "liability", "equity", "income", "expense"]),
    parentId: zod_1.z.string().uuid().nullish(),
    isGroup: zod_1.z.boolean().optional(),
    isPostable: zod_1.z.boolean().optional(),
    isActive: zod_1.z.boolean().optional(),
    isContra: zod_1.z.boolean().optional()
});
exports.CreateAccountSchema = AccountFields.refine(account => account.isContra !== true || account.type === "income" || account.type === "expense", { message: "Contra accounts must be income or expense accounts", path: ["isContra"] });
exports.UpdateAccountSchema = AccountFields.partial().refine(account => account.isContra !== true || account.type === undefined || account.type === "income" || account.type === "expense", { message: "Contra accounts must be income or expense accounts", path: ["isContra"] });
exports.ListAccountQuerySchema = zod_1.z.object({
    type: zod_1.z.enum(["asset", "liability", "equity", "income", "expense"]).optional(),
    isActive: zod_1.z.coerce.boolean().optional(),
    q: zod_1.z.string().trim().max(120).optional(),
    skip: zod_1.z.coerce.number().int().min(0).optional(),
    take: zod_1.z.coerce.number().int().min(1).max(1000).optional(),
    includeBalance: zod_1.z.coerce.boolean().optional()
});
//# sourceMappingURL=account.schemas.js.map