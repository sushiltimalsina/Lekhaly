import { useNavigate, useSearchParams } from "react-router-dom";
import ReturnDocumentEditor from "@/components/app/return-document-editor";

export default function PurchaseReturnCreatePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return <ReturnDocumentEditor kind="purchase" editId={params.get("id")}
    navigate={navigate} detailPath={(id) => `/purchase-return/view/${id}`} />;
}
