import { useNavigate, useSearchParams } from "react-router-dom";
import ReturnDocumentEditor from "@/components/app/return-document-editor";

export default function SalesReturnCreatePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return <ReturnDocumentEditor kind="sales" editId={params.get("id")}
    navigate={navigate} detailPath={(id) => `/sales-return/view/${id}`} />;
}
