import { API_ORIGINS, IS_GUEST } from "../api/apiBase";
import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  FlaskConical,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Stethoscope,
  User,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { DEMO_PASS } from "../utils/demoAccounts";
import { demoStepFromUrl, setDemoFlow } from "../utils/demoFlow";

// =========================================================================
// API Helpers & Global Configs
// =========================================================================
const AUTH_API_BASES = API_ORIGINS;

const loginWithFallback = async (payload) => {
  let lastError;
  for (const apiBase of AUTH_API_BASES) {
    try {
      const res = await axios.post(`${apiBase}/api/Auth/login`, payload);
      return { res, apiBase };
    } catch (err) {
      lastError = err;
      if (err.response) throw err;
    }
  }
  throw lastError;
};

const requestAuthApi = async (method, path, data, stopOnClientError = true) => {
  let lastErr;
  for (const baseUrl of AUTH_API_BASES) {
    try {
      return await axios({
        method,
        url: `${baseUrl}${path}`,
        data,
        timeout: 8000,
      });
    } catch (err) {
      if (stopOnClientError && err?.response?.status >= 400 && err?.response?.status < 500) {
        throw err;
      }
      lastErr = err;
    }
  }
  throw lastErr;
};

// =========================================================================
// Demo accounts for prefilling the login form
// =========================================================================

const QUICK_LOGIN_ACCOUNTS = [
  {
    id: "admin",
    label: "Admin",
    subtitle: "Quản trị hệ thống",
    username: "admin@example.com",
    password: DEMO_PASS,
    redirectTo: "/admin",
    icon: ShieldCheck,
    badgeClass: "bg-[#eaf2ff] text-[#1a68c7]",
  },
  {
    id: "doctor",
    label: "Bác sĩ",
    subtitle: "Khám bệnh & kê đơn",
    username: "doctor1",
    password: DEMO_PASS,
    redirectTo: "/bac-si",
    icon: Stethoscope,
    badgeClass: "bg-[#e7f7f9] text-[#0e889c]",
  },
  {
    id: "ct-reviewer",
    label: "Đọc CT",
    subtitle: "Xác nhận kết quả CT (doctor2)",
    username: "doctor2",
    password: DEMO_PASS,
    redirectTo: "/bac-si",
    icon: Stethoscope,
    badgeClass: "bg-[#e7f7f9] text-[#0e889c]",
  },
  {
    id: "reception",
    label: "Lễ tân",
    subtitle: "Tiếp đón bệnh nhân",
    username: "recep1",
    password: DEMO_PASS,
    redirectTo: "/tiep-don/nhap",
    icon: UserCheck,
    badgeClass: "bg-[#eaf5ff] text-[#2178c9]",
  },
  {
    id: "cashier",
    label: "Thu ngân",
    subtitle: "Thanh toán viện phí",
    username: "cashier1",
    password: DEMO_PASS,
    redirectTo: "/thu-ngan",
    icon: CreditCard,
    badgeClass: "bg-[#e6f8f4] text-[#0f8b7a]",
  },
  {
    id: "technician",
    label: "Kỹ thuật viên",
    subtitle: "Thực hiện cận lâm sàng",
    username: "doctor1",
    password: DEMO_PASS,
    redirectTo: "/can-lam-sang",
    icon: FlaskConical,
    badgeClass: "bg-[#eef1ff] text-[#4361c9]",
  },
].filter((account) => !IS_GUEST || account.id !== "admin");

// Deterministic floating particles so typing never causes jitter
const PARTICLES = [
  { width: 16, left: 6, top: 20, delay: 0.3, duration: 11 },
  { width: 24, left: 15, top: 75, delay: 1.5, duration: 14 },
  { width: 14, left: 26, top: 34, delay: 2.2, duration: 10 },
  { width: 20, left: 38, top: 82, delay: 0.8, duration: 15 },
  { width: 18, left: 49, top: 15, delay: 3.0, duration: 12 },
  { width: 28, left: 62, top: 68, delay: 1.1, duration: 16 },
  { width: 15, left: 74, top: 26, delay: 2.6, duration: 11 },
  { width: 22, left: 85, top: 78, delay: 0.5, duration: 13 },
  { width: 19, left: 92, top: 42, delay: 3.8, duration: 14 },
  { width: 13, left: 12, top: 52, delay: 4.2, duration: 12 },
  { width: 21, left: 54, top: 48, delay: 1.9, duration: 15 },
  { width: 17, left: 79, top: 58, delay: 2.9, duration: 13 },
];

// =========================================================================
// LOGIN FORM
// =========================================================================
const LOGIN_TEXT = {
  welcome: "Chào mừng bạn quay lại",
  loginTitle: "Đăng nhập",
  employeeCode: "Mã nhân viên",
  password: "Mật khẩu",
  passwordPlaceholder: "Nhập mật khẩu",
  forgotPassword: "Quên mật khẩu?",
  forgotMessage: "Tính năng quên mật khẩu đang được cập nhật.",
  rememberMe: "Ghi nhớ đăng nhập",
  loading: "Đang đăng nhập...",
  success: "Đăng nhập thành công",
  invalid: "Sai tên đăng nhập hoặc mật khẩu.",
  successTitle: "Đăng nhập thành công",
  failedTitle: "Đăng nhập không thành công",
  failedMessage: "Mã nhân viên hoặc mật khẩu chưa đúng. Vui lòng kiểm tra lại.",
  systemTitle: "Hệ thống đang gặp sự cố",
  systemMessage: "Chúng tôi chưa kết nối được máy chủ đăng nhập. Vui lòng chờ một lúc rồi thử lại.",
  loginError: "Lỗi đăng nhập:",
  hidePassword: "Ẩn mật khẩu",
  showPassword: "Hiện mật khẩu",
};

const NOTICE_STYLE = {
  success: { icon: CheckCircle2, className: "border-emerald-200 bg-emerald-50 text-emerald-800", iconClassName: "text-emerald-600" },
  error: { icon: AlertCircle, className: "border-red-200 bg-red-50 text-red-800", iconClassName: "text-red-600" },
  warning: { icon: AlertCircle, className: "border-amber-200 bg-amber-50 text-amber-900", iconClassName: "text-amber-600" },
  info: { icon: Info, className: "border-sky-200 bg-sky-50 text-sky-800", iconClassName: "text-sky-600" },
};

function LoginNotice({ notice }) {
  const meta = NOTICE_STYLE[notice.type] || NOTICE_STYLE.info;
  const Icon = meta.icon;
  return (
    <div className={`auth-notice flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${meta.className}`}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconClassName}`} />
      <div>
        <p className="font-semibold leading-snug">{notice.title}</p>
        <p className="mt-0.5 text-xs leading-relaxed">{notice.message}</p>
      </div>
    </div>
  );
}

// /login?buoc=thu-ngan opens with the account of that presentation step already filled in.
const accountFromUrl = () => {
  const step = demoStepFromUrl(window.location.search);
  const account = step && QUICK_LOGIN_ACCOUNTS.find((item) => item.id === step.account);
  return account ? { ...account, redirectTo: step.redirectTo || account.redirectTo } : null;
};

function LoginForm({ onLoginSuccess, onSwitch }) {
  const navigate = useNavigate();
  const [startAccount] = useState(accountFromUrl);
  const [tenDangNhap, setTenDangNhap] = useState(startAccount?.username || "");
  const [matKhau, setMatKhau] = useState(startAccount?.password || "");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState(startAccount);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [notice, setNotice] = useState({ type: "", title: "", message: "" });
  const quickMenuRef = useRef(null);

  useEffect(() => {
    if (!quickMenuOpen) return;
    const handleOutside = (event) => {
      if (quickMenuRef.current && !quickMenuRef.current.contains(event.target)) {
        setQuickMenuOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === "Escape") setQuickMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [quickMenuOpen]);

  const showNotice = (type, title, message) => {
    setNotice({ type, title, message });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setNotice({ type: "", title: "", message: "" });

    try {
      const { res, apiBase } = await loginWithFallback({
        TenDangNhap: tenDangNhap,
        MatKhau: matKhau,
      });

      const data = res.data;

      if (res.status === 200 && data.message === LOGIN_TEXT.success) {
        const user = {
          userId: data.userId,
          tenDangNhap: data.tenDangNhap,
          roles: data.roles || [],
          accessToken: data.token || "",
        };

        localStorage.setItem("userInfo", JSON.stringify(user));
        localStorage.setItem("access_token", data.token);
        localStorage.setItem("tiuv_auth_api_base", apiBase);
        setDemoFlow(Boolean(selectedAccount));
        window.dispatchEvent(new Event("userInfoUpdated"));
        if (typeof onLoginSuccess === "function") onLoginSuccess(user);

        toast.success(
          selectedAccount ? `${LOGIN_TEXT.successTitle} (${selectedAccount.label})` : LOGIN_TEXT.successTitle,
          { containerId: "app-global" }
        );

        window.setTimeout(() => {
          if (selectedAccount) {
            navigate(selectedAccount.redirectTo);
          } else if (user.roles.includes("ADMIN")) {
            navigate("/admin");
          } else {
            navigate("/dashboard");
          }
        }, 280);
      } else {
        showNotice("error", LOGIN_TEXT.failedTitle, LOGIN_TEXT.failedMessage);
      }
    } catch (err) {
      console.error(LOGIN_TEXT.loginError, err);
      if (err.response) {
        const message =
          typeof err.response?.data === "string"
            ? err.response.data
            : err.response?.data?.message || LOGIN_TEXT.failedMessage;
        showNotice("error", LOGIN_TEXT.failedTitle, message || LOGIN_TEXT.invalid);
      } else {
        showNotice("warning", LOGIN_TEXT.systemTitle, LOGIN_TEXT.systemMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSelectAccount = (account) => {
    if (loading) return;
    setQuickMenuOpen(false);
    setNotice({ type: "", title: "", message: "" });
    setSelectedAccount(account);
    setTenDangNhap(account.username);
    setMatKhau(account.password);
  };

  return (
    <div className="w-full h-full flex items-center justify-center px-6 py-8 sm:px-9 overflow-y-auto">
      <div className="w-full max-w-[600px]">
        {/* Header + Apple-style Segmented Mode Toggle */}
        <div className="mb-7 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[30px] font-bold tracking-[-0.025em] text-[#0f2942] leading-tight">
              {LOGIN_TEXT.loginTitle}
            </h2>
            <p className="mt-1 text-[14px] text-[#6d849a]">
              {LOGIN_TEXT.welcome}
            </p>
          </div>

          <div
            className="inline-flex shrink-0 items-center rounded-xl border border-[#e3edf6] bg-[#f4f8fc] p-1"
            role="tablist"
            aria-label="Chuyển chế độ tài khoản"
          >
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134c82] shadow-[0_2px_8px_rgba(15,52,96,0.08)] transition cursor-default"
            >
              Đăng nhập
            </button>
            {!IS_GUEST && (
              <button
                type="button"
                role="tab"
                aria-selected="false"
                onClick={onSwitch}
                className="rounded-lg bg-transparent px-3.5 py-1.5 text-xs font-medium text-[#647e96] transition hover:text-[#134c82] cursor-pointer"
              >
                Đăng ký
              </button>
            )}
          </div>
        </div>

        {IS_GUEST && (
          <p className="mb-4 rounded-xl border border-[#cfe3f5] bg-[#f2f8fe] px-4 py-3 text-sm text-[#134c82]">
            Bản trải nghiệm với dữ liệu mô phỏng. Bấm <b>Đăng nhập nhanh theo vai trò</b> bên dưới, chọn vai trò rồi bấm Đăng nhập.
          </p>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-[#234361]">
              {LOGIN_TEXT.employeeCode}
            </label>
            <div className="auth-input-group">
              <span className="auth-input-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#edf5fc] text-[#3579b2]">
                <User size={16} />
              </span>
              <input
                type="text"
                placeholder="VD: NV001"
                value={tenDangNhap}
                onChange={(e) => {
                  setSelectedAccount(null);
                  setTenDangNhap(e.target.value);
                }}
                className="min-w-0 flex-1 border-none bg-transparent text-[15px] text-[#0f2942] outline-none placeholder:text-[#9cb0c2]"
                required
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <label className="block text-[13px] font-semibold text-[#234361]">{LOGIN_TEXT.password}</label>
              <button
                type="button"
                onClick={() => showNotice("info", LOGIN_TEXT.forgotPassword, LOGIN_TEXT.forgotMessage)}
                className="bg-transparent border-none text-[12.5px] font-medium text-[#1b78bd] hover:text-[#125a94] hover:underline cursor-pointer p-0"
              >
                {LOGIN_TEXT.forgotPassword}
              </button>
            </div>
            <div className="auth-input-group">
              <span className="auth-input-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#edf5fc] text-[#3579b2]">
                <Lock size={16} />
              </span>
              <input
                type={showPassword ? "text" : "password"}
                placeholder={LOGIN_TEXT.passwordPlaceholder}
                value={matKhau}
                onChange={(e) => setMatKhau(e.target.value)}
                className="min-w-0 flex-1 border-none bg-transparent text-[15px] text-[#0f2942] outline-none placeholder:text-[#9cb0c2]"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-transparent text-[#869eb5] transition hover:bg-[#edf5fc] hover:text-[#1b78bd]"
                aria-label={showPassword ? LOGIN_TEXT.hidePassword : LOGIN_TEXT.showPassword}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-[#46627d] select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 cursor-pointer rounded border-[#cbdbe8] text-[#1b78bd] accent-[#1b78bd] focus:ring-2 focus:ring-[#3b82c4]"
              />
              {LOGIN_TEXT.rememberMe}
            </label>
          </div>

          {notice.message && (
            <div>
              <LoginNotice notice={notice} />
            </div>
          )}

          <button
            type="submit"
            autoFocus={Boolean(startAccount)}
            disabled={loading}
            className="auth-submit group mt-1 flex w-full items-center justify-center gap-2 rounded-[14px] border-none px-5 py-3.5 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>{LOGIN_TEXT.loading}</span>
              </>
            ) : (
              <>
                <span>{LOGIN_TEXT.loginTitle}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </>
            )}
          </button>
        </form>

        {/* Clean 1-Button Quick Role Login Dropdown */}
        <div className="mt-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200/80" />
            <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#8fa3b8]">
              Hoặc
            </span>
            <span className="h-px flex-1 bg-slate-200/80" />
          </div>

          <div className="relative" ref={quickMenuRef}>
            <button
              type="button"
              disabled={loading}
              aria-haspopup="menu"
              aria-expanded={quickMenuOpen}
              onClick={() => setQuickMenuOpen((prev) => !prev)}
              className="group flex w-full items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-[#dce8f3] bg-white px-4 py-3 text-sm font-semibold text-[#163a5f] shadow-[0_1px_2px_rgba(15,41,66,0.04)] transition duration-200 hover:border-[#2188c6]/55 hover:bg-[#f6fbff] hover:text-[#125ca3] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#edf5fc] text-[#1b72c8] transition group-hover:bg-[#dff0fd]">
                  <KeyRound className="h-4 w-4" />
                </span>
                <span>
                  {selectedAccount ? `Vai trò đã chọn: ${selectedAccount.label}` : "Đăng nhập nhanh theo vai trò"}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#7b94ac] transition-transform duration-200 ${
                  quickMenuOpen ? "rotate-180 text-[#1b72c8]" : "group-hover:text-[#1b72c8]"
                }`}
              />
            </button>

            {quickMenuOpen && (
              <div
                role="menu"
                className="quick-dropdown-menu absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-[16px] border border-[#dce8f3] bg-white p-1.5 shadow-[0_22px_48px_-12px_rgba(15,41,66,0.22)]"
              >
                {QUICK_LOGIN_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      role="menuitem"
                      disabled={loading}
                      onClick={() => handleSelectAccount(acc)}
                      className="group flex w-full items-center justify-between gap-3 rounded-[11px] px-3 py-2.5 text-left transition hover:bg-[#f2f8fe] cursor-pointer"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${acc.badgeClass}`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13.5px] font-semibold text-[#123354] group-hover:text-[#1565a8]">
                            {acc.label}
                          </span>
                          <span className="block text-[11.5px] text-[#7890a6]">{acc.subtitle}</span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#c5d5e4] transition group-hover:translate-x-0.5 group-hover:text-[#1b72c8]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// REGISTER FORM
// =========================================================================
const REG_TEXT = {
  pageTitle: "Đăng ký tài khoản",
  subtitle: "Tạo tài khoản mới để tham gia hệ thống",
  fullName: "Họ và tên",
  accountCode: "Mã nhân viên",
  email: "Email",
  phone: "Số điện thoại",
  password: "Mật khẩu",
  confirmPassword: "Xác nhận mật khẩu",
  register: "Đăng ký",
  registering: "Đang đăng ký...",
  hasAccount: "Đã có tài khoản? ",
  loginNow: "Đăng nhập ngay",
  required: "*",
  successTitle: "Đăng ký thành công",
  successMessage: "Tài khoản đã được tạo. Liên hệ quản trị viên để được cấp vai trò sử dụng.",
  failedTitle: "Đăng ký không thành công",
  emptyFields: "Vui lòng nhập đầy đủ thông tin.",
  passwordMismatch: "Mật khẩu xác nhận không khớp.",
  hidePassword: "Ẩn mật khẩu",
};

function RegisterNotice({ notice }) {
  const meta = NOTICE_STYLE[notice.type] || NOTICE_STYLE.info;
  const Icon = meta.icon;
  return (
    <div className={`auth-notice flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${meta.className}`}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconClassName}`} />
      <div>
        <p className="font-semibold">{notice.title}</p>
        <p className="mt-0.5 text-xs leading-relaxed">{notice.message}</p>
      </div>
    </div>
  );
}

function RegisterForm({ onSwitch }) {
  const [hoTen, setHoTen] = useState("");
  const [tenDangNhap, setTenDangNhap] = useState("");
  const [matKhau, setMatKhau] = useState("");
  const [xacNhan, setXacNhan] = useState("");
  const [email, setEmail] = useState("");
  const [soDienThoai, setSoDienThoai] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: "", title: "", message: "" });

  const handleRegister = async (e) => {
    e.preventDefault();
    setNotice({ type: "", title: "", message: "" });

    if (!tenDangNhap || !matKhau || !xacNhan) {
      setNotice({ type: "error", title: REG_TEXT.failedTitle, message: REG_TEXT.emptyFields });
      return;
    }
    if (matKhau !== xacNhan) {
      setNotice({ type: "error", title: REG_TEXT.failedTitle, message: REG_TEXT.passwordMismatch });
      return;
    }

    const body = {
      hoTen,
      tenDangNhap,
      matKhau,
      email,
      soDienThoai,
      vaiTroIds: [],
    };

    try {
      setLoading(true);
      const res = await requestAuthApi("post", "/api/Auth/register", body, true);
      console.log("✅ Đăng ký thành công:", res.data);

      setNotice({ type: "success", title: REG_TEXT.successTitle, message: REG_TEXT.successMessage });

      setHoTen("");
      setTenDangNhap("");
      setMatKhau("");
      setXacNhan("");
      setEmail("");
      setSoDienThoai("");

      setTimeout(() => {
        onSwitch();
      }, 2000);
    } catch (err) {
      console.error("❌ Lỗi đăng ký:", err);
      const msg =
        err.response?.data?.message ||
        err.response?.data ||
        "Đăng ký thất bại, vui lòng thử lại!";
      setNotice({
        type: "error",
        title: REG_TEXT.failedTitle,
        message: typeof msg === "string" ? msg : REG_TEXT.failedTitle,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full h-full flex items-center justify-center px-6 py-8 sm:px-9 overflow-y-auto">
      <div className="w-full max-w-[600px]">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[28px] font-bold tracking-[-0.025em] text-[#0f2942] leading-tight">
              {REG_TEXT.pageTitle}
            </h2>
            <p className="mt-1 text-[14px] text-[#6d849a]">{REG_TEXT.subtitle}</p>
          </div>

          <div
            className="inline-flex shrink-0 items-center rounded-xl border border-[#e3edf6] bg-[#f4f8fc] p-1"
            role="tablist"
            aria-label="Chuyển chế độ tài khoản"
          >
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={onSwitch}
              className="rounded-lg bg-transparent px-3.5 py-1.5 text-xs font-medium text-[#647e96] transition hover:text-[#134c82] cursor-pointer"
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134c82] shadow-[0_2px_8px_rgba(15,52,96,0.08)] transition cursor-default"
            >
              Đăng ký
            </button>
          </div>
        </div>

        <form onSubmit={handleRegister}>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#163a5f]">
                {REG_TEXT.fullName}
              </label>
              <div className="auth-input-group">
                <User size={17} className="shrink-0 text-[#7b94ab]" />
                <input
                  type="text"
                  placeholder="Nguyễn Văn A"
                  value={hoTen}
                  onChange={(e) => setHoTen(e.target.value)}
                  className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#163a5f] outline-none placeholder:text-[#9aa9ba]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#163a5f]">
                {REG_TEXT.accountCode} <span className="text-rose-500">{REG_TEXT.required}</span>
              </label>
              <div className="auth-input-group">
                <UserPlus size={17} className="shrink-0 text-[#7b94ab]" />
                <input
                  type="text"
                  placeholder="VD: NV001"
                  value={tenDangNhap}
                  onChange={(e) => setTenDangNhap(e.target.value)}
                  className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#163a5f] outline-none placeholder:text-[#9aa9ba]"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#163a5f]">
                {REG_TEXT.email}
              </label>
              <div className="auth-input-group">
                <Mail size={17} className="shrink-0 text-[#7b94ab]" />
                <input
                  type="email"
                  placeholder="example@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#163a5f] outline-none placeholder:text-[#9aa9ba]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#163a5f]">
                {REG_TEXT.phone}
              </label>
              <div className="auth-input-group">
                <Phone size={17} className="shrink-0 text-[#7b94ab]" />
                <input
                  type="text"
                  placeholder="090xxxxxxx"
                  value={soDienThoai}
                  onChange={(e) => setSoDienThoai(e.target.value)}
                  className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#163a5f] outline-none placeholder:text-[#9aa9ba]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#163a5f]">
                {REG_TEXT.password} <span className="text-rose-500">{REG_TEXT.required}</span>
              </label>
              <div className="auth-input-group">
                <Lock size={17} className="shrink-0 text-[#7b94ab]" />
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Mật khẩu"
                  value={matKhau}
                  onChange={(e) => setMatKhau(e.target.value)}
                  className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#163a5f] outline-none placeholder:text-[#9aa9ba]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="flex shrink-0 rounded-md bg-transparent p-0.5 text-[#7b94ab] hover:text-[#1f6fd6]"
                  aria-label={showPassword ? REG_TEXT.hidePassword : "Hiện mật khẩu"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#163a5f]">
                {REG_TEXT.confirmPassword} <span className="text-rose-500">{REG_TEXT.required}</span>
              </label>
              <div className="auth-input-group">
                <Lock size={17} className="shrink-0 text-[#7b94ab]" />
                <input
                  type={showConfirm ? "text" : "password"}
                  placeholder="Nhập lại mật khẩu"
                  value={xacNhan}
                  onChange={(e) => setXacNhan(e.target.value)}
                  className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#163a5f] outline-none placeholder:text-[#9aa9ba]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  className="flex shrink-0 rounded-md bg-transparent p-0.5 text-[#7b94ab] hover:text-[#1f6fd6]"
                  aria-label={showConfirm ? REG_TEXT.hidePassword : "Hiện xác nhận"}
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          </div>

          <p className="mt-2 text-sm text-slate-600">
            Tài khoản đăng ký mới cần được quản trị viên cấp vai trò trước khi sử dụng các phân hệ.
          </p>

          {notice.message && (
            <div className="mt-3">
              <RegisterNotice notice={notice} />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="auth-submit mt-5 flex w-full items-center justify-center gap-2 rounded-[10px] border-none px-4 py-3.5 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? REG_TEXT.registering : REG_TEXT.register}
          </button>

          <div className="mt-4 text-center text-sm text-[#5b6b7c]">
            <span>{REG_TEXT.hasAccount}</span>
            <button
              type="button"
              onClick={onSwitch}
              className="bg-transparent font-bold text-[#1f6fd6] hover:underline cursor-pointer"
            >
              {REG_TEXT.loginNow}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ClinicShowcasePanel({ logoSrc, illustrationSrc, caption }) {
  return (
    <div className="clinic-illustration-card relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[22px] border border-[#dcecf7] px-8 py-7">
      {/* Soft harmonious sky-to-mint ambient light behind illustration */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="clinic-glow-1 absolute -top-20 -right-16 h-72 w-72 rounded-full bg-sky-200/55 blur-3xl" />
        <span className="clinic-glow-2 absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-teal-200/50 blur-3xl" />
      </div>

      {/* Top-left crisp brand lockup */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#d9eaf6] bg-white/90 px-3.5 py-1.5 shadow-[0_4px_14px_rgba(23,100,181,0.06)] backdrop-blur-sm">
          <img src={logoSrc} alt="tiuv clinic" className="h-5 w-5 rounded-md object-contain" />
          <span className="text-[11px] font-bold tracking-[0.14em] text-[#17599e]">TIUV CLINIC</span>
        </div>
      </div>

      {/* Center: On-topic modern medical clinic illustration seamlessly blended */}
      <div className="my-auto flex items-center justify-center py-2">
        <div className="clinic-illus-float relative w-full max-w-[490px] mix-blend-multiply">
          <img
            src={illustrationSrc}
            alt="Minh họa tư vấn y tế tại phòng khám TIUV Clinic"
            className="mx-auto max-h-[500px] w-full object-contain"
          />
        </div>
      </div>

      {/* Bottom quiet single-line medical caption */}
      <div className="relative z-10 text-center">
        <p className="text-[13px] font-medium tracking-wide text-[#496c8c]">
          {caption}
        </p>
      </div>
    </div>
  );
}

// =========================================================================
// MAIN AUTH PAGE WITH CLASSIC SLIDING OVERLAY & ANIMATED BACKGROUND
// =========================================================================
const AuthPage = ({ onLoginSuccess }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isRegister, setIsRegister] = useState(location.pathname === "/register");
  const logoSrc = `${process.env.PUBLIC_URL}/logo-clinic.svg`;
  const clinicIllusSrc = `${process.env.PUBLIC_URL}/clinic-illustration.jpg`;

  useEffect(() => {
    setIsRegister(location.pathname === "/register");
  }, [location.pathname]);

  const switchToRegister = useCallback(() => {
    setIsRegister(true);
    navigate("/register", { replace: true });
  }, [navigate]);

  const switchToLogin = useCallback(() => {
    setIsRegister(false);
    navigate("/login", { replace: true });
  }, [navigate]);

  return (
    <div className="auth-page-container min-h-screen w-full flex items-center justify-center relative overflow-hidden bg-gradient-to-br from-[#eaf6fb] to-[#d7ecfb] px-4 py-8">
      {/* Background Floating Particles */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        {PARTICLES.map((p, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-sky-200 opacity-45 animate-particle"
            style={{
              width: `${p.width}px`,
              height: `${p.width}px`,
              left: `${p.left}%`,
              top: `${p.top}%`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            }}
          />
        ))}
      </div>

      {/* Background Decorative Blobs & Halo */}
      <div className="pointer-events-none absolute inset-[-15%] login-aurora z-0">
        <span className="login-blob login-blob-left-1" />
        <span className="login-blob login-blob-left-2" />
        <span className="login-blob login-blob-left-3" />
        <span className="login-halo" />
      </div>

      {/* Main Sliding Auth Card Container */}
      <div
        className={`auth-wrapper relative overflow-hidden bg-white rounded-[28px] shadow-[0_30px_90px_-15px_rgba(15,52,96,0.16)] z-10 border border-white/80 ${
          isRegister ? "right-panel-active" : ""
        }`}
        data-mode={isRegister ? "register" : "login"}
      >
        {/* Left Side: LoginForm */}
        <div className="auth-form-container sign-in-container">
          <LoginForm onLoginSuccess={onLoginSuccess} onSwitch={switchToRegister} />
        </div>

        {/* Right Side: RegisterForm */}
        <div className="auth-form-container sign-up-container">
          <RegisterForm onSwitch={switchToLogin} />
        </div>

        {/* Sliding Overlay Container — modern medical clinic illustration */}
        <div className="overlay-container">
          <div className="overlay">
            {/* Left Overlay Panel (when Register is active) */}
            <div className="overlay-panel overlay-left">
              <ClinicShowcasePanel
                logoSrc={logoSrc}
                illustrationSrc={clinicIllusSrc}
                caption="Hệ thống quản lý phòng khám đa khoa · Đăng ký nhân sự"
              />
            </div>

            {/* Right Overlay Panel (when Login is active) */}
            <div className="overlay-panel overlay-right">
              <ClinicShowcasePanel
                logoSrc={logoSrc}
                illustrationSrc={clinicIllusSrc}
                caption="Hệ thống hỗ trợ quản lý phòng khám đa khoa TIUV"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Styles for Sliding Transition & Animations */}
      <style>{`
        .auth-wrapper {
          width: min(1440px, 96vw);
          max-width: 100%;
          min-height: 700px;
          display: flex;
        }

        .clinic-illustration-card {
          background: linear-gradient(155deg, #edf7ff 0%, #f7fcff 48%, #e4f8f6 100%);
        }

        .clinic-illus-float {
          animation: clinicIllusFloat 7s ease-in-out infinite;
        }
        @keyframes clinicIllusFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-5px); }
        }

        .clinic-glow-1 {
          animation: clinicGlowDrift 15s ease-in-out infinite;
        }
        .clinic-glow-2 {
          animation: clinicGlowDrift 18s ease-in-out infinite reverse;
        }
        @keyframes clinicGlowDrift {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(18px, 16px) scale(1.08); }
        }

        .auth-form-container {
          position: absolute;
          top: 0;
          height: 100%;
          transition: all 0.65s cubic-bezier(0.77, 0, 0.175, 1);
        }

        .sign-in-container {
          left: 0;
          width: 50%;
          z-index: 2;
          opacity: 1;
          pointer-events: auto;
        }

        .sign-up-container {
          left: 0;
          width: 50%;
          opacity: 0;
          z-index: 1;
          pointer-events: none;
        }

        .auth-wrapper.right-panel-active .sign-in-container {
          transform: translateX(100%);
          opacity: 0;
          z-index: 1;
          pointer-events: none;
        }

        .auth-wrapper.right-panel-active .sign-up-container {
          transform: translateX(100%);
          opacity: 1;
          z-index: 5;
          pointer-events: auto;
          animation: showForm 0.65s;
        }

        @keyframes showForm {
          0%, 49.99% { opacity: 0; z-index: 1; }
          50%, 100% { opacity: 1; z-index: 5; }
        }

        .overlay-container {
          position: absolute;
          top: 0;
          left: 50%;
          width: 50%;
          height: 100%;
          overflow: hidden;
          transition: transform 0.65s cubic-bezier(0.77, 0, 0.175, 1);
          z-index: 10;
        }

        .auth-wrapper.right-panel-active .overlay-container {
          transform: translateX(-100%);
        }

        .overlay {
          background: transparent;
          position: relative;
          left: -100%;
          height: 100%;
          width: 200%;
          transform: translateX(0);
          transition: transform 0.65s cubic-bezier(0.77, 0, 0.175, 1);
        }

        .auth-wrapper.right-panel-active .overlay {
          transform: translateX(50%);
        }

        .overlay-panel {
          position: absolute;
          display: flex;
          align-items: stretch;
          justify-content: center;
          flex-direction: column;
          padding: 16px;
          top: 0;
          height: 100%;
          width: 50%;
          transform: translateX(0);
          transition: transform 0.65s cubic-bezier(0.77, 0, 0.175, 1);
        }

        .overlay-left {
          transform: translateX(-15%);
          opacity: 0;
          pointer-events: none;
          transition: transform 0.65s cubic-bezier(0.77, 0, 0.175, 1), opacity 0.65s cubic-bezier(0.77, 0, 0.175, 1);
        }

        .auth-wrapper.right-panel-active .overlay-left {
          transform: translateX(0);
          opacity: 1;
          pointer-events: auto;
        }

        .overlay-right {
          right: 0;
          transform: translateX(0);
          opacity: 1;
          pointer-events: auto;
          transition: transform 0.65s cubic-bezier(0.77, 0, 0.175, 1), opacity 0.65s cubic-bezier(0.77, 0, 0.175, 1);
        }

        .auth-wrapper.right-panel-active .overlay-right {
          transform: translateX(15%);
          opacity: 0;
          pointer-events: none;
        }

        /* Aurora background */
        .login-aurora {
          position: absolute;
          inset: -15%;
          animation: loginHueShift 22s ease-in-out infinite;
        }
        @keyframes loginHueShift {
          0%, 100% { filter: hue-rotate(0deg); }
          50% { filter: hue-rotate(16deg); }
        }

        .login-blob {
          position: absolute;
          pointer-events: none;
          border-radius: 9999px;
          filter: blur(45px);
          opacity: 0.55;
        }
        .login-blob-left-1 {
          width: 300px; height: 300px;
          top: 6%; left: 4%;
          background: radial-gradient(circle at 30% 30%, #a7e0f2, #5fb6e0 70%);
          animation: loginMorph1 19s ease-in-out infinite;
        }
        .login-blob-left-2 {
          width: 240px; height: 240px;
          bottom: 10%; left: 14%;
          background: radial-gradient(circle at 60% 40%, #cdeefb, #8fcdec 70%);
          animation: loginMorph2 24s ease-in-out infinite;
        }
        .login-blob-left-3 {
          width: 200px; height: 200px;
          top: 36%; left: 56%;
          background: radial-gradient(circle at 50% 50%, #bfe6f5, #73c2e6 70%);
          animation: loginMorph3 17s ease-in-out infinite;
        }

        .login-halo {
          position: absolute;
          top: 50%; left: 50%;
          width: 420px; height: 420px;
          margin: -210px 0 0 -210px;
          border-radius: 9999px;
          background: conic-gradient(from 0deg, rgba(31,111,214,.16), rgba(20,184,196,.1), rgba(31,111,214,.16));
          filter: blur(55px);
          animation: loginSpinHalo 32s linear infinite;
        }

        @keyframes loginMorph1 {
          0%,100% { transform: translate(0,0) scale(1) rotate(0deg); border-radius: 60% 40% 30% 70%/50% 60% 40% 50%; }
          33% { transform: translate(50px,40px) scale(1.15) rotate(18deg); border-radius: 40% 60% 70% 30%/60% 30% 70% 40%; }
          66% { transform: translate(-25px,30px) scale(.9) rotate(-12deg); border-radius: 50% 50% 40% 60%/40% 60% 50% 50%; }
        }
        @keyframes loginMorph2 {
          0%,100% { transform: translate(0,0) scale(1) rotate(0deg); border-radius: 50% 50% 60% 40%/60% 40% 50% 50%; }
          50% { transform: translate(-35px,-28px) scale(1.18) rotate(-16deg); border-radius: 60% 40% 30% 70%/50% 60% 40% 50%; }
        }
        @keyframes loginMorph3 {
          0%,100% { transform: translate(0,0) scale(1) rotate(0deg); border-radius: 55% 45% 50% 50%/45% 55% 45% 55%; }
          50% { transform: translate(30px,-32px) scale(1.1) rotate(14deg); border-radius: 40% 60% 60% 40%/60% 40% 60% 40%; }
        }
        @keyframes loginSpinHalo { to { transform: rotate(360deg); } }

        .auth-input-group {
          display: flex;
          align-items: center;
          gap: 11px;
          border: 1.5px solid #e1ebf4;
          border-radius: 14px;
          background: #f9fcff;
          padding: 8px 12px 8px 9px;
          min-height: 50px;
          transition: border-color .22s ease, box-shadow .22s ease, background-color .22s ease;
        }
        .auth-input-group:hover {
          border-color: #c8dced;
        }
        .auth-input-group .auth-input-icon {
          transition: background-color 0.2s ease, color 0.2s ease, transform 0.2s ease;
        }
        .auth-input-group:focus-within {
          background: #ffffff;
          border-color: #2188c6;
          box-shadow: 0 0 0 4px rgba(33, 136, 198, .12), 0 4px 12px -4px rgba(15, 52, 96, .08);
        }
        .auth-input-group:focus-within .auth-input-icon {
          background: #e1f1fd;
          color: #166db8;
          transform: scale(1.03);
        }

        .auth-submit {
          position: relative;
          overflow: hidden;
          background: linear-gradient(95deg, #1b72c8 0%, #1d92c4 52%, #1cb5b3 100%);
          background-size: 180% 100%;
          background-position: 0% 0%;
          box-shadow: 0 10px 24px -6px rgba(27, 114, 200, .40), inset 0 1px 0 rgba(255, 255, 255, .28);
          transition: background-position .45s ease, transform .18s ease, box-shadow .25s ease;
        }
        .auth-submit:hover:not(:disabled) {
          background-position: 100% 0%;
          box-shadow: 0 14px 28px -6px rgba(27, 114, 200, .48), inset 0 1px 0 rgba(255, 255, 255, .32);
          transform: translateY(-1px);
        }
        .auth-submit:active:not(:disabled) {
          transform: scale(.98);
        }

        .quick-role-btn:hover:not(:disabled) svg {
          color: #1f6fd6;
        }

        .quick-dropdown-menu {
          animation: quickMenuIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) both;
          transform-origin: bottom center;
        }
        @keyframes quickMenuIn {
          from { opacity: 0; transform: translateY(6px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        .auth-notice {
          animation: authNoticeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) both;
          transform-origin: top center;
        }
        @keyframes authNoticeIn {
          from { opacity: 0; transform: translateY(-8px) scale(.98); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes particle {
          0% { transform: translateY(0) scale(0.8); opacity: 0; }
          50% { transform: translateY(-80px) translateX(15px) scale(1.1); opacity: 0.7; }
          100% { transform: translateY(-160px) translateX(-10px) scale(0.9); opacity: 0; }
        }
        .animate-particle {
          animation: particle linear infinite;
        }

        @keyframes overlayFloat {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          50% { transform: translateY(-15px) rotate(8deg); }
        }
        .overlay-float-1 { animation: overlayFloat 6s ease-in-out infinite; }
        .overlay-float-2 { animation: overlayFloat 8s ease-in-out infinite -2s; }
        .overlay-float-3 { animation: overlayFloat 7s ease-in-out infinite -4s; }

        @media (max-width: 768px) {
          .auth-wrapper {
            flex-direction: column;
            min-height: auto;
            height: auto;
            width: 100%;
            max-width: 450px;
          }
          .auth-form-container {
            position: relative;
            width: 100% !important;
            height: auto;
            transform: none !important;
            opacity: 1 !important;
            transition: none;
          }
          .sign-in-container, .sign-up-container { display: block; }
          .overlay-container { display: none; }
          .auth-wrapper[data-mode="login"] .sign-up-container { display: none; }
          .auth-wrapper[data-mode="register"] .sign-in-container { display: none; }
        }
      `}</style>
    </div>
  );
};

export default AuthPage;
