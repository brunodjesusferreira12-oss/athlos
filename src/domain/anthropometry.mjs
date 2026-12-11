// Estimates for adults. All input lengths in cm; mass in kg.
export const FORMULA_VERSION='1.0.0';
const valid=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const inches=v=>v/2.54;
const estimate=(pct,weight,height)=>{
 if(!Number.isFinite(pct)||pct<=0||pct>=100)return null;
 const fat=weight==null?null:weight*pct/100;
 const ffm=fat==null?null:weight-fat;
 return {fat_pct:pct,fat_kg:fat,fat_free_kg:ffm,ffmi:ffm==null?null:ffm/(height/100)**2};
};
export function calculateAnthropometry(input={}){
 const h=valid(input.height_cm,100,250)?input.height_cm:null;
 const w=valid(input.weight_kg,20,400)?input.weight_kg:null;
 const age=Number.isInteger(input.age_years)&&valid(input.age_years,18,120)?input.age_years:null;
 const sex=['male','female'].includes(input.equation_sex)?input.equation_sex:null;
 const measure=(name,min=20,max=250)=>valid(input[name],min,max)?input[name]:null;
 const neck=measure('neck_cm',10,100),abd=measure('abdomen_navel_cm'),waist=measure('waist_natural_cm'),iliac=measure('waist_iliac_cm'),hip=measure('hip_cm');
 const bmi=h&&w?w/(h/100)**2:null;
 let navy=null,rfm=null,deurenberg=null;
 if(age!==null&&h&&sex){
 if(sex==='male'&&neck&&abd&&abd>neck)navy=estimate(86.010*Math.log10(inches(abd-neck))-70.041*Math.log10(inches(h))+36.76,w,h);
 if(sex==='female'&&neck&&waist&&hip&&waist+hip>neck)navy=estimate(163.205*Math.log10(inches(waist+hip-neck))-97.684*Math.log10(inches(h))-78.387,w,h);
 if(iliac)rfm=estimate(64-20*h/iliac+12*(sex==='female'?1:0),w,h);
 if(bmi!==null)deurenberg=estimate(1.2*bmi+0.23*age-10.8*(sex==='male'?1:0)-5.4,w,h);
 }
 return {formula_version:FORMULA_VERSION,bmi,waist_height_ratio:iliac&&h?iliac/h:null,waist_hip_ratio:waist&&hip?waist/hip:null,estimates:{navy,rfm,deurenberg}};
}
export function bilateralDifference(right,left){
 if(!valid(right,1,250)||!valid(left,1,250))return null;
 return {difference_cm:right-left,absolute_difference_cm:Math.abs(right-left),difference_pct:100*Math.abs(right-left)/((right+left)/2)};
}
