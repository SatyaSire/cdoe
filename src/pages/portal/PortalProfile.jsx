import React, { useEffect, useState } from "react";
import { PageHeader, Panel } from "@/components/common/DashboardBits";
import { api, errText } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const PROFILE_LABELS = {
  full_name: "Name",
  email: "Email",
  reference_number: "Registration reference",
  date_of_birth: "Date of birth",
  gender: "Gender",
  programme: "Programme",
  admission_year: "Admission year",
  batch: "Batch",
  semester: "Semester",
  faculty_id: "Faculty ID",
  designation: "Designation",
  department: "Department",
  qualification: "Qualification",
  specialization: "Specialization",
  professional_experience: "Professional experience",
  status: "Account status",
  is_active: "Active account",
  created_at: "Account created",
};

function display(value) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value || "Not available";
}

export default function PortalProfile() {
  const { activeRole } = useAuth();
  const [profile, setProfile] = useState(null);
  const [mobile, setMobile] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/portal/profile")
      .then(({ data }) => {
        if (!active) return;
        setProfile(data.profile);
        setMobile(data.editable.mobile || "");
        setCountryCode(data.editable.country_code || "+91");
      })
      .catch((requestError) => {
        if (active) setError(errText(requestError, "Unable to load your profile."));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveContact(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const { data } = await api.patch("/portal/profile/contact", {
        mobile,
        country_code: countryCode,
      });
      setProfile(data.profile);
      setMobile(data.editable.mobile || "");
      setCountryCode(data.editable.country_code || "+91");
      setMessage("Contact details updated.");
    } catch (requestError) {
      setError(errText(requestError, "Unable to update your contact details."));
    } finally {
      setSaving(false);
    }
  }

  const readOnlyFields = Object.entries(PROFILE_LABELS).filter(([key]) => key in (profile || {}));
  const title = activeRole === "faculty" ? "My Faculty Profile" : "My Student Profile";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Account"
        title={title}
        subtitle="Administrative and academic allocation fields are read-only. Only your contact number can be changed here."
      />
      {loading ? (
        <p className="text-sm text-[#64788f]">Loading profile…</p>
      ) : error && !profile ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="Read-only account and academic information">
            {error && <p role="alert" className="mb-3 text-sm text-red-800">{error}</p>}
            <dl className="grid gap-4 sm:grid-cols-2">
              {readOnlyFields.map(([key, label]) => (
                <div key={key}>
                  <dt className="text-xs font-medium text-[#64788f]">{label}</dt>
                  <dd className="mt-1 break-words text-sm text-[#102F59]">{display(profile[key])}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Editable contact information">
            <form onSubmit={saveContact} className="space-y-4">
              <label className="block text-sm font-medium text-[#102F59]">
                Country code
                <input
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value)}
                  autoComplete="tel-country-code"
                  required
                  className="mt-1 block w-full rounded-lg border border-[#D6E1EE] px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-[#102F59]">
                Mobile number
                <input
                  value={mobile}
                  onChange={(event) => setMobile(event.target.value)}
                  autoComplete="tel-national"
                  inputMode="tel"
                  required
                  className="mt-1 block w-full rounded-lg border border-[#D6E1EE] px-3 py-2"
                />
              </label>
              {message && <p role="status" className="text-sm text-green-800">{message}</p>}
              {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#102F59] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save contact details"}
              </button>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
