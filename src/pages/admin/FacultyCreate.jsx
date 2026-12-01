import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, errText } from "@/lib/api";
import { PageHeader } from "@/components/common/DashboardBits";
import { Button } from "@/components/ui/button";
import FacultyForm from "@/pages/admin/FacultyForm";

export default function FacultyCreate() {
  const navigate = useNavigate();
  const [meta, setMeta] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/admin/faculty/meta").then(({ data }) => setMeta(data)).catch((e) => toast.error(errText(e)));
  }, []);

  const submit = async (payload) => {
    setBusy(true);
    setErrors({});
    try {
      const { data } = await api.post("/admin/faculty", payload);
      toast.success("Faculty account created.");
      navigate(`/admin/faculty-management/${data.faculty.id}`);
    } catch (e) {
      setErrors(e?.response?.data?.detail?.errors || {});
      toast.error(errText(e, "Please review the highlighted information."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader eyebrow="Faculty Management" title="Add faculty" subtitle="Create a secure faculty account and define its academic permissions."
        actions={<Button variant="outline" onClick={() => navigate("/admin/faculty-management")} className="border-[#D6E1EE] text-[#102F59]"><ArrowLeft /> Back to faculty</Button>} />
      <FacultyForm meta={meta} errors={errors} busy={busy} onSubmit={submit} submitLabel="Create faculty account" />
    </div>
  );
}
