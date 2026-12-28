"use client";
import {useEffect,useState} from "react";
/** Hydration-safe initial desktop table / mobile card preference. The user can still switch views. */
export function useNativeRecordView<T extends string>(){
 const [mode,setMode]=useState<T>("cards" as T);
 useEffect(()=>{if(window.matchMedia("(min-width:760px)").matches)setMode("table" as T);},[]);
 return [mode,setMode] as const;
}
