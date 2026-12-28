"use client";

import * as React from "react";
import { Button, Input } from "@lekhaly/ui";
import { apiRequest } from "@/lib/api/client";
import { getAccountTypes, type AccountRecord, type AccountType, type AccountTypeOption, FALLBACK_ACCOUNT_TYPE_OPTIONS } from "@/lib/api/accounts";
import { getCompany } from "@/lib/api/auth";
import { X, Save, ChevronDown, FolderPlus, BookPlus, Plus, Check } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import SearchableSelect from "@/components/app/searchable-select";
import { listWithholdingTaxRules, type WithholdingTaxRule } from "@/lib/api/taxes";

type AccountGroupInput = {
    code: string;
    name: string;
    type: AccountType;
    parentId?: string | null;
    isPostable: boolean;
    isContra: boolean;
    tdsApplicable: boolean;
    tdsRuleId: string;
};

type ParentGroupOption = { id: string; name: string; code: string; type: AccountType; parentId?: string | null };

function sortAccountGroups(options: ParentGroupOption[]) {
    return [...options].sort((left, right) =>
        left.code.localeCompare(right.code, undefined, { numeric: true, sensitivity: "base" })
        || left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" })
    );
}

function getRootGroup(options: ParentGroupOption[], groupId?: string | null) {
    let current = options.find(option => option.id === groupId);
    const visited = new Set<string>();
    while (current?.parentId && !visited.has(current.id)) {
        visited.add(current.id);
        const parent = options.find(option => option.id === current?.parentId);
        if (!parent) break;
        current = parent;
    }
    return current;
}

function getGroupPath(options: ParentGroupOption[], type: AccountType, parentId?: string | null) {
    const path: string[] = [];
    let current = options.find(option => option.id === parentId && option.type === type);
    while (current?.parentId) {
        path.unshift(current.id);
        current = options.find(option => option.id === current?.parentId && option.type === type);
    }
    return path;
}

type AddAccountGroupDialogProps = {
    open: boolean;
    mode: "group" | "account";
    onClose: () => void;
    onSuccess: (account: any) => void | Promise<void>;
    parentOptions?: ParentGroupOption[];
    requireParent?: boolean;
    initialType?: AccountGroupInput["type"];
    initialParentId?: string;
    showPostCreateActions?: boolean;
    editingAccount?: AccountRecord;
};

export default function AddAccountGroupDialog({ open, mode, onClose, onSuccess, parentOptions = [], requireParent = false, initialType = "asset", initialParentId, showPostCreateActions = true, editingAccount }: AddAccountGroupDialogProps) {
    const isGroup = mode === "group";
    const isEditing = Boolean(editingAccount);
    const DialogIcon = isGroup ? FolderPlus : BookPlus;
    const [typeOptions, setTypeOptions] = React.useState<AccountTypeOption[]>(FALLBACK_ACCOUNT_TYPE_OPTIONS);
    const findRootParent = (type: AccountGroupInput["type"]) => parentOptions.find(option => option.type === type && option.parentId == null)?.id ?? null;
    const rootParentOptions = sortAccountGroups(parentOptions.filter(option => option.parentId == null));
    const initialLedgerRoot = getRootGroup(parentOptions, editingAccount?.parentId ?? initialParentId)?.id
        ?? findRootParent(editingAccount?.type ?? initialType)
        ?? "";
    const [ledgerRootId, setLedgerRootId] = React.useState(initialLedgerRoot);
    const [ledgerGroupPath, setLedgerGroupPath] = React.useState<string[]>(() => getGroupPath(parentOptions, editingAccount?.type ?? initialType, editingAccount?.parentId ?? initialParentId));
    const [form, setForm] = React.useState<AccountGroupInput>({
        code: "",
        name: "",
        type: initialType,
        parentId: isGroup ? initialParentId ?? findRootParent(initialType) : initialParentId ?? null,
        isPostable: false, // Groups are generally not postable
        isContra: false,
        tdsApplicable: false,
        tdsRuleId: "",
    });
    const [subgroupPath, setSubgroupPath] = React.useState<string[]>([]);
    const matchingRoot = parentOptions.find(option => option.type === form.type && option.parentId == null);
    const selectedParentGroup = parentOptions.find(option => option.id === form.parentId);
    const ledgerGroupSelectors: { label: string; options: ParentGroupOption[]; valueId: string }[] = [];
    if (ledgerRootId) {
        let parentId = ledgerRootId;
        for (let depth = 0; depth <= parentOptions.length; depth += 1) {
            const options = sortAccountGroups(parentOptions.filter(option => option.parentId === parentId));
            if (!options.length) break;
            const valueId = ledgerGroupPath[depth] ?? "";
            ledgerGroupSelectors.push({
                label: depth === 0 ? "Account Group" : `Subgroup under ${parentOptions.find(option => option.id === parentId)?.name ?? "selected group"}`,
                options,
                valueId,
            });
            if (!valueId) break;
            parentId = valueId;
        }
    }
    const subgroupSelectors: { label: string; options: ParentGroupOption[]; valueId: string }[] = [];
    if (isGroup && !isEditing && matchingRoot) {
        let parentId = matchingRoot.id;
        for (let depth = 0; depth <= parentOptions.length; depth += 1) {
            const options = sortAccountGroups(parentOptions.filter(option => option.type === form.type && option.parentId === parentId));
            if (!options.length) break;
            const valueId = subgroupPath[depth] ?? "";
            subgroupSelectors.push({
                label: depth === 0 ? "Parent Group" : `Subgroup under ${parentOptions.find(option => option.id === parentId)?.name ?? "selected group"}`,
                options,
                valueId,
            });
            if (!valueId) break;
            parentId = valueId;
        }
    }
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [createGroupOpen, setCreateGroupOpen] = React.useState(false);
    const [createdGroup, setCreatedGroup] = React.useState<any>(null);
    const [createLedgerOpen, setCreateLedgerOpen] = React.useState(false);
    const [tdsEnabled, setTdsEnabled] = React.useState(false);
    const [tdsRules, setTdsRules] = React.useState<WithholdingTaxRule[]>([]);
    React.useEffect(() => {
        if (!open || isGroup) return;
        let active = true;
        getCompany()
            .then(company => { if (active) setTdsEnabled(company?.tdsEnabled === true); })
            .catch(() => { if (active) setTdsEnabled(false); });
        return () => { active = false; };
    }, [open, isGroup]);
    React.useEffect(() => {
        if (open && !isGroup && tdsEnabled) listWithholdingTaxRules({ isActive: true }).then(setTdsRules).catch(() => setTdsRules([]));
        if (!tdsEnabled) setTdsRules([]);
    }, [open, isGroup, tdsEnabled]);
    React.useEffect(() => {
        let mounted = true;
        getAccountTypes()
            .then((options) => {
                if (!mounted) return;
                if (Array.isArray(options) && options.length > 0) setTypeOptions(options);
            })
            .catch(() => undefined);

        if (!open) return () => {
            mounted = false;
        };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        setForm(editingAccount ? {
            code: editingAccount.code,
            name: editingAccount.name,
            type: editingAccount.type,
            parentId: editingAccount.parentId ?? null,
            isPostable: Boolean(editingAccount.isPostable),
            isContra: Boolean(editingAccount.isContra),
            tdsApplicable: Boolean(editingAccount.tdsApplicable),
            tdsRuleId: editingAccount.tdsRuleId ?? "",
        } : {
            code: "",
            name: "",
            type: initialType,
            parentId: isGroup ? initialParentId ?? findRootParent(initialType) : initialParentId ?? null,
            isPostable: mode === "account",
            isContra: false,
            tdsApplicable: false,
            tdsRuleId: "",
        });
        setLedgerRootId(getRootGroup(parentOptions, editingAccount?.parentId ?? initialParentId)?.id
            ?? findRootParent(editingAccount?.type ?? initialType)
            ?? "");
        setLedgerGroupPath(getGroupPath(parentOptions, editingAccount?.type ?? initialType, editingAccount?.parentId ?? initialParentId));
        setSubgroupPath(isGroup ? getGroupPath(parentOptions, editingAccount?.type ?? initialType, editingAccount?.parentId ?? initialParentId) : []);
        setError(null);
        setCreatedGroup(null);
        setCreateLedgerOpen(false);
        return () => {
            mounted = false;
            document.body.style.overflow = previousOverflow;
        };
    }, [open, mode, initialType, initialParentId, isGroup, editingAccount?.id]);

    const typeChoices = typeOptions.length ? typeOptions : FALLBACK_ACCOUNT_TYPE_OPTIONS;
    const typeLabel = (value: AccountType) => typeChoices.find(option => option.value === value)?.label ?? value;

    if (!open) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim()) {
            setError("Account name is required");
            return;
        }
        if (isGroup && requireParent && !form.parentId) {
            setError(`No ${form.type} root type is available for this group.`);
            return;
        }
        if (!isGroup && !form.parentId && !isEditing) {
            setError("Choose an account group");
            return;
        }
        setSaving(true);
        setError(null);
        try {
            const res = await apiRequest<any>({
                method: isEditing ? "PUT" : "POST",
                path: isEditing ? `/accounts/${encodeURIComponent(editingAccount!.id)}` : "/accounts",
                body: {
                    ...form,
                    isGroup,
                    isPostable: !isGroup,
                    name: form.name.trim(),
                    code: form.code.trim() || undefined,
                },
            });
            await onSuccess(res);
            if (isGroup && showPostCreateActions && !isEditing) {
                setCreatedGroup(res);
                return;
            }
            onClose();
            setForm({
                code: "",
                name: "",
                type: "asset",
                parentId: null,
                isPostable: false,
                isContra: false,
                tdsApplicable: false,
                tdsRuleId: "",
            });
        } catch (err: any) {
            setError(err?.message ?? `Failed to create ${mode}`);
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[10000] grid place-items-center bg-black/40 backdrop-blur-md p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-lg rounded-[2.5rem] border bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950 overflow-hidden animate-in zoom-in-95 duration-200">
                <div className={cn(
                    "flex items-center justify-between border-b px-8 py-6 dark:border-slate-800",
                    isGroup ? "bg-indigo-50/70 dark:bg-indigo-950/20" : "bg-emerald-50/70 dark:bg-emerald-950/20"
                )}>
                    <div className="flex items-center gap-4">
                        <div className={cn(
                            "h-12 w-12 rounded-2xl flex items-center justify-center",
                            isGroup ? "bg-indigo-100 text-indigo-600 dark:bg-indigo-950/30" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30"
                        )}>
                            <DialogIcon className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black tracking-tight text-foreground leading-none">{isEditing ? `Edit ${isGroup ? "Account Group" : "Ledger Account"}` : isGroup ? "Add Account Group" : "Add Ledger Account"}</h3>
                            <p className="text-xs font-medium text-muted-foreground mt-1">{isGroup ? "Create a heading to organize related accounts." : "Create an account that can receive transactions."}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {createdGroup ? (
                    <div className="space-y-6 p-8">
                        <div>
                            <h4 className="text-lg font-bold text-foreground">Group created</h4>
                            <p className="mt-1 text-sm text-muted-foreground">{createdGroup.code} · {createdGroup.name} is ready for ledger accounts.</p>
                        </div>
                        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
                            <Button type="button" variant="outline" onClick={onClose}>Done</Button>
                            <Button type="button" onClick={() => setCreateLedgerOpen(true)} className="bg-emerald-600 text-white hover:bg-emerald-700">
                                <BookPlus className="mr-2 h-4 w-4" />
                                Add ledger here
                            </Button>
                        </div>
                    </div>
                ) : <form onSubmit={handleSubmit} className="max-h-[calc(100vh-9rem)] overflow-y-auto p-8 space-y-6">
                    {error && (
                        <div className="text-xs font-bold text-red-600 bg-red-50 dark:bg-red-900/20 p-4 rounded-2xl animate-in shake duration-300">
                            {error}
                        </div>
                    )}

                    {isGroup ? (
                        <>
                            <label className="space-y-1.5 block">
                                <span className="text-[10px] font-black text-slate-500 ml-1 uppercase tracking-widest">Financial Type</span>
                                <div className="relative">
                                    <select autoFocus disabled={requireParent || isEditing} value={form.type} onChange={e => {
                                        const type = e.target.value as AccountGroupInput["type"];
                                        setForm({ ...form, type, parentId: findRootParent(type) });
                                        setSubgroupPath([]);
                                    }} className="h-12 w-full appearance-none rounded-2xl bg-slate-50 border-none dark:bg-slate-900 px-4 text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all cursor-pointer">
                                        {typeChoices.map(option => (
                                            <option key={option.value} value={option.value}>{option.label}</option>
                                        ))}
                                    </select>
                                    <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                                </div>
                            </label>
                            <span className="ml-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">Parent Group</span>
                            {subgroupSelectors.map((selector, depth) => (
                                <div key={`${selector.label}-${depth}`} className="space-y-1.5">
                                    <span className="ml-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">{selector.label}</span>
                                    <SearchableSelect
                                        options={selector.options}
                                        valueId={selector.valueId}
                                        onChange={id => {
                                            setSubgroupPath(current => [...current.slice(0, depth), id]);
                                            setForm(current => ({ ...current, parentId: id }));
                                        }}
                                        getLabel={group => `${group.code} · ${group.name}`}
                                        menuZIndex={10020}
                                        placeholder={`Search ${selector.label.toLowerCase()}...`}
                                        emptyText="No child groups found"
                                        buttonClassName="h-12 rounded-2xl border-none bg-slate-50 dark:bg-slate-900 shadow-none focus-visible:ring-2 focus-visible:ring-indigo-500/20"
                                    />
                                </div>
                            ))}
                            <label className="space-y-1.5 block">
                                <span className="text-[10px] font-black text-slate-500 ml-1 uppercase tracking-widest">Group Code (Optional)</span>
                                <Input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="Generated automatically when blank" className="h-12 rounded-2xl bg-slate-50 border-none dark:bg-slate-900 focus-visible:ring-indigo-500/20" />
                            </label>
                        </>
                    ) : null}

                    {!isGroup && (
                        <div className="space-y-2">
                            <div className="space-y-1.5">
                                <span className="ml-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">Main Parent Group</span>
                                <SearchableSelect
                                    options={rootParentOptions}
                                    valueId={ledgerRootId}
                                    onChange={id => {
                                        const root = rootParentOptions.find(option => option.id === id);
                                        setLedgerRootId(id);
                                        setLedgerGroupPath([]);
                                        setForm(current => ({
                                            ...current,
                                            parentId: id || null,
                                            type: root?.type ?? current.type,
                                            isContra: root?.type === "asset" || root?.type === "income" || root?.type === "expense" ? current.isContra : false,
                                            tdsApplicable: root?.type === current.type ? current.tdsApplicable : false,
                                            tdsRuleId: root?.type === current.type ? current.tdsRuleId : "",
                                        }));
                                    }}
                                    getLabel={group => `${group.code} · ${group.name}`}
                                    menuZIndex={10020}
                                    placeholder="Choose a main group..."
                                    emptyText="No main groups are available"
                                    buttonClassName="h-12 rounded-2xl border-none bg-slate-50 dark:bg-slate-900 shadow-none focus-visible:ring-2 focus-visible:ring-emerald-500/20"
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="ml-1 text-[10px] font-black uppercase tracking-widest text-slate-500">Account Group (Required)</span>
                                <button type="button" disabled={!ledgerRootId} onClick={() => setCreateGroupOpen(true)} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white shadow-md shadow-indigo-600/20 hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                                    <Plus className="h-3.5 w-3.5" />
                                    Add new
                                </button>
                            </div>
                            {ledgerGroupSelectors.length ? ledgerGroupSelectors.map((selector, depth) => (
                                <div key={`${selector.label}-${depth}`} className="space-y-1.5">
                                    <span className="ml-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">{selector.label}</span>
                                    <SearchableSelect
                                        options={selector.options}
                                        valueId={selector.valueId}
                                        onChange={id => {
                                            const nextPath = [...ledgerGroupPath.slice(0, depth), ...(id ? [id] : [])];
                                            const group = selector.options.find(option => option.id === id);
                                            const nextType = group?.type ?? form.type;
                                            setLedgerGroupPath(nextPath);
                                            setForm(current => ({
                                                ...current,
                                                parentId: id || (depth === 0 ? ledgerRootId : ledgerGroupPath[depth - 1] ?? ledgerRootId),
                                                type: nextType,
                                                isContra: nextType === "asset" || nextType === "income" || nextType === "expense" ? current.isContra : false,
                                                tdsApplicable: nextType === current.type ? current.tdsApplicable : false,
                                                tdsRuleId: nextType === current.type ? current.tdsRuleId : "",
                                            }));
                                        }}
                                        getLabel={group => `${group.code} · ${group.name}`}
                                        menuZIndex={10020}
                                        placeholder={`Search ${selector.label.toLowerCase()}...`}
                                        emptyText="No child groups found"
                                        buttonClassName="h-12 rounded-2xl border-none bg-slate-50 dark:bg-slate-900 shadow-none focus-visible:ring-2 focus-visible:ring-emerald-500/20"
                                    />
                                </div>
                            )) : <p className="px-1 text-xs text-muted-foreground">Choose a main group first. It has no subgroups, so the ledger will be created directly under it.</p>}
                        </div>
                    )}


                    {!isGroup && (
                        <label className="space-y-1.5 block">
                            <span className="text-[10px] font-black text-slate-500 ml-1 uppercase tracking-widest">Account Code (Optional)</span>
                            <Input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="Generated automatically when blank" className="h-12 rounded-2xl bg-slate-50 border-none dark:bg-slate-900 focus-visible:ring-emerald-500/20" />
                        </label>
                    )}

                    <label className="space-y-1.5 block">
                        <span className="text-[10px] font-black text-slate-500 ml-1 uppercase tracking-widest">{isGroup ? "Group Name" : "Account Name"}</span>
                        <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={isGroup ? "e.g. Current Assets" : "e.g. Cash in Hand"} className={cn("h-12 rounded-2xl bg-slate-50 border-none dark:bg-slate-900", isGroup ? "focus-visible:ring-indigo-500/20" : "focus-visible:ring-emerald-500/20")} />
                    </label>

                    {isGroup ? (
                        <p className="text-xs text-muted-foreground">
                            {selectedParentGroup ? selectedParentGroup.id === matchingRoot?.id ? `No subgroup selected. This group will be placed under the ${typeLabel(form.type)} root.` : `This group will be placed under ${selectedParentGroup.name}.` : requireParent ? `No ${form.type} root type is available for this subgroup.` : `No ${form.type} root group exists yet. This group will be created at the top level.`}
                        </p>
                    ) : (
                        <p className="text-xs text-muted-foreground">Choose a main group, then select an account group within it. The ledger inherits its classification from that group.</p>
                    )}

                    {!isGroup && tdsEnabled && (form.type === "income" || form.type === "expense") && (
                        <div className="space-y-3">
                            <label className={cn(
                                "group flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-4 transition-all duration-200",
                                form.tdsApplicable
                                    ? "border-emerald-500/50 bg-emerald-500/[0.08] shadow-sm shadow-emerald-900/10"
                                    : "border-border/60 bg-card/30 hover:border-emerald-500/35 hover:bg-emerald-500/[0.035]"
                            )}>
                                <input type="checkbox" checked={form.tdsApplicable} onChange={(event) => setForm((current) => ({ ...current, tdsApplicable: event.target.checked, tdsRuleId: event.target.checked ? current.tdsRuleId : "" }))} className="peer sr-only" />
                                <span className={cn(
                                    "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors",
                                    form.tdsApplicable ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-400/70 bg-background text-transparent group-hover:border-emerald-500/70 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/50"
                                )} aria-hidden="true">
                                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                                </span>
                                <span className="min-w-0"><span className="block text-sm font-semibold text-foreground">Apply TDS to this ledger</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">Expense ledgers use supplier payment rules; income ledgers use customer receipt rules.</span></span>
                            </label>
                            {form.tdsApplicable && <SearchableSelect<WithholdingTaxRule> valueId={form.tdsRuleId} options={tdsRules.filter((rule) => form.type === "expense" ? rule.direction === "withheld_by_company" && (rule.appliesTo === "payment" || rule.appliesTo === "both") : rule.direction === "withheld_from_company" && (rule.appliesTo === "receipt" || rule.appliesTo === "both"))} onChange={(id) => setForm((current) => ({ ...current, tdsRuleId: id }))} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Search active TDS rules..." emptyText="No matching active rules. Add one in Tax Configuration." menuZIndex={10030} />}
                        </div>
                    )}

                    {!isGroup && (form.type === "asset" || form.type === "income" || form.type === "expense") && (
                        <label className={cn(
                            "group flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-4 transition-all duration-200",
                            form.isContra
                                ? "border-sky-500/50 bg-sky-500/[0.08] shadow-sm shadow-sky-900/10"
                                : "border-border/60 bg-card/30 hover:border-sky-500/35 hover:bg-sky-500/[0.035]"
                        )}>
                            <input
                                type="checkbox"
                                checked={form.isContra}
                                onChange={e => setForm(current => ({ ...current, isContra: e.target.checked }))}
                                className="peer sr-only"
                            />
                            <span className={cn(
                                "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors",
                                form.isContra ? "border-sky-500 bg-sky-500 text-white" : "border-slate-400/70 bg-background text-transparent group-hover:border-sky-500/70 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-500/50"
                            )} aria-hidden="true">
                                <Check className="h-3.5 w-3.5" strokeWidth={3} />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-sm font-semibold text-foreground">
                                    {form.type === "asset" ? "Contra-asset account" : form.type === "income" ? "Contra-income account" : "Contra-expense account"}
                                </span>
                                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                                    {form.type === "asset"
                                        ? "Offsets assets on the Balance Sheet, such as accumulated depreciation."
                                        : form.type === "income"
                                            ? "Reduces reported income, such as sales returns or discounts."
                                            : "Offsets reported expenses, such as expense rebates."}
                                </span>
                            </span>
                        </label>
                    )}

                    <div className="flex justify-end gap-3 pt-4">
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-12 px-8 rounded-2xl text-xs font-black border border-border/60 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all uppercase tracking-widest text-slate-600 dark:text-slate-400"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving || (isGroup && requireParent && !form.parentId)}
                            className={cn(
                                "h-12 px-10 rounded-2xl text-xs font-black text-white transition-all flex items-center justify-center gap-2 uppercase tracking-[0.2em] whitespace-nowrap",
                                isGroup ? "bg-indigo-600 hover:bg-indigo-700 shadow-2xl shadow-indigo-600/20" : "bg-emerald-600 hover:bg-emerald-700 shadow-2xl shadow-emerald-600/20"
                            )}
                        >
                            <Save className="h-4 w-4 shrink-0" />
                            {saving ? "Saving..." : isEditing ? "Save Changes" : isGroup ? "Create Group" : "Create Ledger Account"}
                        </button>
                    </div>
                </form>}
            </div>
            {mode === "account" && (
                <AddAccountGroupDialog
                    open={createGroupOpen}
                    mode="group"
                    requireParent={Boolean(matchingRoot)}
                    initialType={form.type}
                    initialParentId={form.parentId ?? undefined}
                    showPostCreateActions={false}
                    parentOptions={parentOptions}
                    onClose={() => setCreateGroupOpen(false)}
                    onSuccess={async group => {
                        setForm(current => ({ ...current, type: group.type, parentId: group.id }));
                        setCreateGroupOpen(false);
                        await onSuccess(group);
                    }}
                />
            )}
            {isGroup && createdGroup && (
                <AddAccountGroupDialog
                    open={createLedgerOpen}
                    mode="account"
                    initialType={createdGroup.type}
                    initialParentId={createdGroup.id}
                    parentOptions={[...parentOptions, createdGroup]}
                    onClose={() => setCreateLedgerOpen(false)}
                    onSuccess={async account => {
                        await onSuccess(account);
                        setCreateLedgerOpen(false);
                        onClose();
                    }}
                />
            )}
        </div>,
        document.body
    );
}
