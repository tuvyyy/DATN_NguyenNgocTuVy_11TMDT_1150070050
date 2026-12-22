import { finishDemoStep } from "../../../utils/demoFlow";
import React,{useState,useEffect} from "react";
import {createPortal} from "react-dom";
import {http} from "../../../api/BacSiApi";
import {toast} from "react-toastify";

export default function CtReview(){
  const [queue,setQueue]=useState([]);
  const [active,setActive]=useState(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    const load=()=>http.get("/api/ct-review").then(({data})=>{
      if(live)setQueue(Array.isArray(data)?data:[]);
    }).catch(()=>{});
    load();
    const id=setInterval(load,30000);
    return ()=>{live=false;clearInterval(id);};
  },[]);
  async function confirm(){
    setBusy(true);
    try{
      const res=await http.patch("/api/ct-review/"+active.id,{nhapLuc:active.nhapLuc});
      if(res.status!==200)throw new Error();
      setQueue(list=>list.filter(x=>x.id!==active.id));
      setActive(null);
      toast.success("Đã xác nhận kết quả CT. Kỹ thuật viên có thể gửi kết quả.");
      finishDemoStep("ctConfirmed");
    }catch{toast.error("Không thể xác nhận. Hãy tải lại và kiểm tra phân công.");}
    finally{setBusy(false);}
  }
  return <>
    {queue.map(x=><button type="button" className="rounded-lg bg-sky-100 text-sky-800 px-3 py-2 text-xs font-bold" key={x.id}
      onClick={()=>setActive(x)}>Đọc CT · {x.maBn} · #{x.id}</button>)}
    {active && createPortal(<div className="fixed inset-0 z-[1300] bg-slate-900/40 flex items-center justify-center">
      <section role="dialog" aria-label="Xác nhận kết quả CT" className="bg-white text-slate-800 rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] overflow-auto p-6 space-y-3 text-sm">
        <h2 className="text-lg font-bold text-sky-800">{active.tenDvkt} · Lần {active.lanChup}</h2>
        <strong>{active.hoTen} · {active.maBn}</strong>
        {[["chanDoanChiDinh","Chẩn đoán"],["ghiChu","Yêu cầu"],["diUngCt","Dị ứng"],["ketQuaText","Mô tả"],["ketLuanCt","Kết luận"],["danDoCt","Lời dặn"]].map(([k,label])=>
          <div className="whitespace-pre-wrap break-words" key={k}><b>{label}</b>　{active[k]||"Chưa ghi nhận"}</div>)}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={()=>setActive(null)}>Đóng</button>
          <button type="button" disabled={busy} onClick={confirm} className="rounded-lg bg-[#0077B6] text-white px-4 py-2 font-bold">Xác nhận kết quả</button>
        </div>
      </section>
    </div>,document.body)}
  </>;
}
