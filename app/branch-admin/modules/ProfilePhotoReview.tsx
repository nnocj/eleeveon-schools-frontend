"use client";

import {useEffect, useState, useRef} from "react";
import { inspectProfilePhoto, verifyPhotoChoice, type PhotoScope, type PhotoChoice } from "../../lib/media/photoReview";
import { uploadMediaAsset } from "../../lib/media/mediaUpload";

type Props = PhotoScope & { saving: boolean; selected?: PhotoChoice; onSelect: (choice?: PhotoChoice)=>void };

export default function ProfilePhotoReview(props: Props) {
  const {accountId,schoolId,branchId,ownerTable,ownerId,reference,saving,selected,onSelect}=props;
  const [review,setReview]=useState<Awaited<ReturnType<typeof inspectProfilePhoto>>>(null);
  const [open,setOpen]=useState(false);
  const [src,setSrc]=useState("");
  const [loaded,setLoaded]=useState(false);
  const [message,setMessage]=useState("");
  const inFlight=useRef(false);
  const [working,setWorking]=useState(false);
  useEffect(()=>{
    let active=true;
    setOpen(false);setReview(null);setLoaded(false);setMessage("");
    void inspectProfilePhoto({accountId,schoolId,branchId,ownerTable,ownerId,reference})
      .then(value=>{if(active)setReview(value);}).catch(()=>{if(active)setReview(null);});
    return ()=>{active=false;};
  },[accountId,schoolId,branchId,ownerTable,ownerId,reference]);
  useEffect(()=>{
    if (!open || !review || review.kind==="notice") {setSrc("");return;}
    if (review.kind==="link") {setSrc(review.choice.src);return;}
    const local=URL.createObjectURL(review.bytes);
    setSrc(local);
    return ()=>URL.revokeObjectURL(local);
  },[open,review]);
  if (selected) return <div role="status">Photo selected. Save this profile to finish.{" "}
    <button type="button" disabled={saving} onClick={()=>onSelect()}>Undo selection</button></div>;
  if (!review) return message ? <small role="status">{message}</small> : null;
  if (review.kind==="notice") return <small role="status">{review.message}</small>;
  const {kind,choice}=review;
  const accept=async()=>{
    if (inFlight.current || !loaded || saving) return;
    inFlight.current=true;setWorking(true);
    try{
      await verifyPhotoChoice({accountId,schoolId,branchId,ownerTable,ownerId,reference},choice,kind);
      if(kind==="link") { onSelect(choice); return; }
      if(!navigator.onLine) {setMessage("Reconnect before retrying.");return;}
      const result=await uploadMediaAsset(choice.assetId,choice);
      if (!result.url) throw new Error("Upload pending");
      setReview(null);setMessage("Photo uploaded. Wait for sync and check the other device.");
    }catch{setMessage("Could not complete the action. Check the connection, sync and reopen this profile.");}
    finally{setWorking(false);inFlight.current=false;}
  };
  return <div style={{marginBlock:8,padding:10,border:"1px solid currentColor",borderRadius:8}}>
    <small>{kind==="link"?"A different saved photo is linked to this profile.":"This photo has no confirmed upload. A copy is available on this device."}</small>
    {!open ? <div><button type="button" disabled={saving} onClick={()=>setOpen(true)}>
      {kind==="link"?"Review saved photo":"Review device copy"}</button></div> : <>
      {src && <img src={src} alt="Photo for verification" referrerPolicy="no-referrer"
        style={{display:"block",width:112,height:112,objectFit:"contain",marginBlock:8}}
        onLoad={()=>{setLoaded(true);setMessage("");}}
        onError={()=>{setLoaded(false);setMessage("Photo unavailable. Leave unchanged and check the original file.");}}/>}
      <small>Continue only if this is the correct, approved photo for this person.
        {kind==="retry"?" Retry uploads it immediately.":" The link changes when you save."}</small>
      <div><button type="button" disabled={!loaded || working || saving} onClick={()=>void accept()}>
        {working?"Checking…":kind==="link"?"Use this photo":"Retry upload"}</button>{" "}
        <button type="button" disabled={working} onClick={()=>{setOpen(false);setLoaded(false);setMessage("");}}>Cancel</button>
      </div></>}
    {message && <small role="status">{message}</small>}
  </div>;
}
