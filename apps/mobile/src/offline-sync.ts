import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { api, apiMessage } from "./api";
import { listPendingSales, updateOfflineSale, type LocalSale } from "./offline-store";

type DeviceResponse = { deviceId: string; proformaPrefix: string };
type ConversionResponse = {
  invoiceId?: string;
  voucherId: string;
  voucherNumber: string;
};

async function getDeviceClientId(companyId: string) {
  const key = `lekhaly.mobile-device.${companyId}`;
  const stored = await SecureStore.getItemAsync(key);
  if (stored) return stored;
  const clientId = Crypto.randomUUID();
  await SecureStore.setItemAsync(key, clientId);
  return clientId;
}

async function registerDevice(token: string, companyId: string): Promise<DeviceResponse> {
  const platform = Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : "web";
  return api<DeviceResponse>("/sync/devices/register", {
    method: "POST",
    body: JSON.stringify({
      clientId: await getDeviceClientId(companyId),
      label: `Lekhaly ${Platform.OS}`,
      platform
    })
  }, token);
}

async function syncSale(sale: LocalSale, deviceId: string, token: string) {
  const isSales = sale.kind === "sales";
  let proformaId = sale.serverProformaId;
  if (!proformaId) {
    const proforma = await api<{ id: string }>("/proforma/create", {
      method: "POST",
      body: JSON.stringify({
        deviceId,
        clientId: sale.id,
        voucherType: isSales ? "sales_invoice" : sale.kind,
        memo: sale.payload.memo || undefined,
        payload: isSales
          ? {
              voucherDate: sale.payload.date,
              partyId: sale.payload.partyId,
              memo: sale.payload.memo || undefined,
              invoice: sale.payload
            }
          : sale.payload
      })
    }, token);
    proformaId = proforma.id;
    await updateOfflineSale(sale.id, { serverProformaId: proformaId });
  }

  const converted = await api<ConversionResponse>(`/proforma/${proformaId}/convert`, {
    method: "POST",
    body: JSON.stringify({ idempotencyKey: `${sale.id}-convert` })
  }, token);
  if (!converted.voucherId || !converted.voucherNumber || (isSales && !converted.invoiceId)) {
    throw new Error("The server did not confirm a final document number.");
  }
  await updateOfflineSale(sale.id, {
    syncState: "synced",
    syncError: null,
    serverProformaId: proformaId,
    invoiceId: converted.invoiceId || converted.voucherId,
    invoiceNumber: converted.voucherNumber
  });
}

export async function syncPendingSales(companyId: string, token: string) {
  const pending = await listPendingSales(companyId);
  if (!pending.length) return { synced: 0, failed: 0, pending: 0 };

  let device: DeviceResponse;
  try {
    device = await registerDevice(token, companyId);
  } catch (error) {
    const message = apiMessage(error);
    for (const sale of pending) {
      await updateOfflineSale(sale.id, { syncState: "error", syncError: message });
    }
    return { synced: 0, failed: pending.length, pending: pending.length };
  }

  let synced = 0;
  let failed = 0;
  for (const sale of pending) {
    await updateOfflineSale(sale.id, { syncState: "syncing", syncError: null });
    try {
      await syncSale(sale, device.deviceId, token);
      synced += 1;
    } catch (error) {
      await updateOfflineSale(sale.id, {
        syncState: "error",
        syncError: apiMessage(error)
      });
      failed += 1;
    }
  }

  const remaining = await listPendingSales(companyId);
  return { synced, failed, pending: remaining.length };
}
