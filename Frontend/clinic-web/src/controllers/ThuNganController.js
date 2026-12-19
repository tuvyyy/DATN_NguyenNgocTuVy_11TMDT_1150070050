import Swal from "sweetalert2";
import { confirmPayment, getReceipt, getWaitingPatients } from "../api/ThuNganApi";

export async function loadWaitingPatients(type, setList) {
  const data = await getWaitingPatients(type);
  setList(Array.isArray(data) ? data : []);
}

export const handleViewBill = (maHoaDon, navigate, options) => {
  if (!maHoaDon) return;
  navigate(`/thu-ngan/detail/${encodeURIComponent(maHoaDon)}`, options);
};

export const handleConfirmPayment = async (maHd, idThuNgan, paymentMethod) => {
  if (!idThuNgan) throw new Error("Thiếu thông tin thu ngân. Vui lòng đăng nhập lại.");
  return confirmPayment(maHd, idThuNgan, paymentMethod);
};

const pendingReceipts=new Set();
export async function handlePrintReceipt(maHoaDon) {
  if(pendingReceipts.has(maHoaDon))return;
  const win=window.open("","_blank","width=900,height=900");
  if(!win)return Swal.fire("Không thể mở cửa sổ in","Hãy cho phép cửa sổ bật lên.","warning");
  pendingReceipts.add(maHoaDon);
  try {
    win.opener=null;
    const data=await getReceipt(maHoaDon,true);
    if(!data || data.type!=="application/pdf")throw new Error();
    const url=URL.createObjectURL(data);
    win.location.replace(url);
    setTimeout(()=>URL.revokeObjectURL(url),120000);
  }catch{
    win.close();
    await Swal.fire("Không thể in phiếu thu","Kiểm tra giao dịch đã xác nhận và quyền in.","warning");
  }finally{pendingReceipts.delete(maHoaDon);}
}
