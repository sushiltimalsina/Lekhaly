DO $$
DECLARE
    tenant record;
    revenue_id text;
    revenue_level integer;
    income_root_id text;
    account_code text;
BEGIN
    FOR tenant IN SELECT id FROM "Company" ORDER BY id FOR NO KEY UPDATE
    LOOP
        IF EXISTS (
            SELECT 1
            FROM "ChartOfAccount" AS account
            JOIN "ChartOfAccount" AS parent ON parent.id = account."parentId"
            WHERE account."companyId" = tenant.id AND parent."companyId" = tenant.id
              AND lower(account.name) IN ('sales return', 'sales returns')
              AND account.type = 'income' AND account."isContra" AND account."isActive"
              AND NOT account."isGroup" AND account."isPostable"
              AND parent.type = 'income' AND parent."isGroup" AND parent."isActive"
              AND (parent.code = '4100' OR lower(parent.name) = 'revenue from operations')
        ) THEN
            CONTINUE;
        END IF;

        SELECT id, level INTO revenue_id, revenue_level
        FROM "ChartOfAccount"
        WHERE "companyId" = tenant.id AND type = 'income' AND "isGroup" AND "isActive"
          AND (code = '4100' OR lower(name) = 'revenue from operations')
        ORDER BY (code = '4100') DESC, code
        LIMIT 1;

        IF revenue_id IS NULL THEN
            SELECT id INTO income_root_id
            FROM "ChartOfAccount"
            WHERE "companyId" = tenant.id AND code = '4000' AND type = 'income' AND "isGroup" AND "isActive";

            SELECT candidate::text INTO STRICT account_code
            FROM generate_series(4100, 4199) AS candidate
            WHERE candidate <> 4130
              AND NOT EXISTS (
                  SELECT 1 FROM "ChartOfAccount" WHERE "companyId" = tenant.id AND code = candidate::text
              )
            ORDER BY candidate LIMIT 1;

            INSERT INTO "ChartOfAccount" (
                id, "companyId", code, name, type, "controlPurpose", "parentId", level, "isGroup", "isPostable", "updatedAt"
            ) VALUES (
                gen_random_uuid()::text, tenant.id, account_code, 'Revenue from Operations', 'income', 'general_income',
                income_root_id, CASE WHEN income_root_id IS NULL THEN 0 ELSE 1 END, true, false, CURRENT_TIMESTAMP
            )
            RETURNING id, level INTO revenue_id, revenue_level;
        END IF;

        SELECT candidate::text INTO STRICT account_code
        FROM generate_series(4130, 4199) AS candidate
        WHERE NOT EXISTS (
            SELECT 1 FROM "ChartOfAccount" WHERE "companyId" = tenant.id AND code = candidate::text
        )
        ORDER BY candidate LIMIT 1;

        INSERT INTO "ChartOfAccount" (
            id, "companyId", code, name, type, "controlPurpose", "parentId", level, "isContra", "updatedAt"
        ) VALUES (
            gen_random_uuid()::text, tenant.id, account_code, 'Sales Returns', 'income', 'general_income',
            revenue_id, revenue_level + 1, true, CURRENT_TIMESTAMP
        );
    END LOOP;
END $$;
