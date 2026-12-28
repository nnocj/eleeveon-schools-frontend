"use client";
import {createContext,useContext,useEffect,useState} from "react";
import {DEFAULT_COUNTRY,WEST_AFRICA,readRegionalCountry,type RegionCountry} from "../../../lib/region/west-africa";
export type DocumentRegion={country:RegionCountry;currencySymbol:string};
export const DocumentRegionContext=createContext<DocumentRegion|null>(null);
/** Outside a branch-scoped workspace the device preference is sufficient. */
export function useDocumentRegion():DocumentRegion{
 const scoped=useContext(DocumentRegionContext);
 const [fallback,setFallback]=useState<RegionCountry>(DEFAULT_COUNTRY);
 useEffect(()=>{if(!scoped)setFallback(readRegionalCountry());},[!!scoped]);
 return scoped??{country:fallback,currencySymbol:WEST_AFRICA[fallback].symbol};
}
