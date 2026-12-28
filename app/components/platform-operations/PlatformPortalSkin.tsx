"use client";
import React from "react";
import "./platform-portal-skin.css";
export function platformNativeRoute<P extends object>(Component:React.ComponentType<P>){
 return function NativePlatformRoute(props:P){return <div className="platform-native"><Component {...props}/></div>;};
}
