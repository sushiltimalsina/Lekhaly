"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReturnDocumentEditor from "@/components/app/return-document-editor";

function CreateReturn() {
  const router = useRouter();
  const params = useSearchParams();
  return <ReturnDocumentEditor kind="purchase" editId={params.get("id")}
    navigate={(path) => router.push(path)} detailPath={(id) => `/purchase-return/${id}`} />;
}

export default function PurchaseReturnCreatePage() {
  return <Suspense fallback={<p>Loading return?</p>}><CreateReturn /></Suspense>;
}
