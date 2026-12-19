import React, { useEffect, useRef, useState } from "react";
import { Building2, Search } from "lucide-react";
import { getDoctorExaminations } from "../../api/BaoCaoApi";

const COLUMNS = [
  "Bệnh nhân", "Hồ sơ / Lượt khám", "Phòng khám", "Bắt đầu lúc", "Hoàn thành lúc",
  "Chẩn đoán cuối", "Hướng xử trí", "CLS / Đơn thuốc", "Doanh thu",
];

function groupExaminations(visits) {
  const departments = new Map();
  for (const visit of visits) {
    const key = visit.department.toLocaleLowerCase("vi-VN");
    if (!departments.has(key)) departments.set(key, { name: visit.department, doctors: new Map() });
    const { doctors } = departments.get(key);
    if (!doctors.has(visit.doctorId)) doctors.set(visit.doctorId, []);
    doctors.get(visit.doctorId).push(visit);
  }
  return Array.from(departments.values());
}

export default function DoctorExaminationReport({ filters, formatDateTime, formatMoney, numberFormat, Pagination }) {
  const [draft, setDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const scrollArea = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getDoctorExaminations({ ...filters, keyword, page, pageSize }, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / pageSize));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setResult(data);
        if (scrollArea.current) scrollArea.current.scrollTop = 0;
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, keyword, page, pageSize, attempt]);

  const search = (event) => {
    event.preventDefault();
    setKeyword(draft.trim());
    setPage(1);
  };

  const hasResults = !error && result?.items.length > 0;
  const formattedDateTime = (value) => formatDateTime(value) || "—";

  return (
    <div className="doctor-report__combined">
      <header className="doctor-report__combined-toolbar">
        <div>
          <h3>BÁO CÁO KHÁM BỆNH</h3>
          <p>Lượt khám hoàn thành theo khoa và bác sĩ.</p>
        </div>
        <form onSubmit={search} role="search" aria-label="Tìm trong báo cáo khám bệnh">
          <label htmlFor="examination-report-search">Tìm lượt khám</label>
          <div>
            <input
              id="examination-report-search"
              type="search"
              value={draft}
              maxLength={150}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Tên bệnh nhân, bác sĩ, khoa, phòng, mã hồ sơ…"
            />
            <button type="submit"><Search size={17} aria-hidden="true" /> Tìm kiếm</button>
          </div>
        </form>
      </header>

      {loading && <p className="doctor-report__combined-feedback" role="status">Đang tải lượt khám…</p>}
      {error && (
        <p className="doctor-report__combined-feedback" role="alert">
          {error} <button type="button" onClick={() => setAttempt((value) => value + 1)}>Thử lại</button>
        </p>
      )}
      {!loading && !error && !hasResults && (
        <p className="doctor-report__combined-feedback" role="status">Không có lượt khám hoàn thành phù hợp.</p>
      )}

      {hasResults && (
        <>
          <div ref={scrollArea} className="doctor-report__combined-scroll" tabIndex={0} role="region" aria-label="Chi tiết từng lượt khám theo khoa và bác sĩ" aria-busy={loading}>
            <table aria-label="Chi tiết báo cáo khám bệnh">
              <thead>
                <tr>{COLUMNS.map((title) => <th scope="col" key={title}>{title}</th>)}</tr>
              </thead>
              {groupExaminations(result.items).map(({ name, doctors }) => (
                Array.from(doctors, ([doctorId, visits], index) => (
                  <tbody key={`${name}-${doctorId}`}>
                    {index === 0 && (
                      <tr className="doctor-report__combined-department">
                        <th colSpan={COLUMNS.length}>
                          <span><Building2 size={19} aria-hidden="true" /> {name}</span>
                        </th>
                      </tr>
                    )}
                    <tr className="doctor-report__combined-doctor">
                      <th colSpan={COLUMNS.length} scope="rowgroup">
                        <span>{visits[0].doctorName}{visits[0].doctorCode && <small>{visits[0].doctorCode}</small>}</span>
                      </th>
                    </tr>
                    {visits.map((visit) => (
                      <tr key={visit.id}>
                        <td>
                          <strong>{visit.patientName || visit.patientCode || "—"}</strong>
                          {visit.patientCode && <small>{visit.patientCode}</small>}
                          {visit.isDemo && <small className="doctor-report__combined-demo">Mô phỏng</small>}
                        </td>
                        <td><strong>{visit.recordCode || "—"}</strong><small>Lượt #{visit.id}</small></td>
                        <td>{visit.room || "—"}</td>
                        <td className="doctor-report__combined-time">{formattedDateTime(visit.startedAt)}</td>
                        <td className="doctor-report__combined-time">{formattedDateTime(visit.completedAt)}</td>
                        <td>{visit.diagnosis || "—"}</td>
                        <td>{visit.disposition || "—"}</td>
                        <td>
                          <span className="whitespace-nowrap">{numberFormat.format(visit.labOrderCount)} chỉ định</span>
                          <small>{visit.hasPrescription ? "Có đơn thuốc" : "Không có đơn thuốc"}</small>
                        </td>
                        <td className="doctor-report__combined-revenue">{formatMoney(visit.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                ))
              ))}
            </table>
          </div>
          <Pagination
            total={result.total}
            page={result.page}
            pageSize={result.pageSize}
            loading={loading}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </>
      )}
    </div>
  );
}
