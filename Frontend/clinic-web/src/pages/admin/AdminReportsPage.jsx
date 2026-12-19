import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ReportWorkspace } from "../BaoCao";

export default function AdminReportsPage({ forecast = false }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (!forecast && params.get("type") === "visit-analytics") {
    params.delete("type");
    return <Navigate to={{ pathname: "/admin/du-bao", search: params.toString() }} replace />;
  }

  const type = forecast ? "visit-analytics" : "doctor-department";
  return <ReportWorkspace key={type} fixedType={type} />;
}
