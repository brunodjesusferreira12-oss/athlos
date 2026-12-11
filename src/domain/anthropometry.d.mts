export const FORMULA_VERSION:string;
export type Estimate={fat_pct:number;fat_kg:number|null;fat_free_kg:number|null;ffmi:number|null};
export function calculateAnthropometry(input?:Record<string,number|string|null>):{formula_version:string;bmi:number|null;waist_height_ratio:number|null;waist_hip_ratio:number|null;estimates:{navy:Estimate|null;rfm:Estimate|null;deurenberg:Estimate|null}};
export function bilateralDifference(right:number|null,left:number|null):{difference_cm:number;absolute_difference_cm:number;difference_pct:number}|null;