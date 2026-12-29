import { useEffect, useState } from "react";
import { ScanLine } from "lucide-react";

const STEPS = {
  bill: ["BillLens is scanning your documents...", "Extracting line items, quantities, and rates...", "Checking for duplicate charges and math errors...", "Comparing rates against reference benchmarks...", "Preparing your itemized audit summary..."],
  package: ["BillLens is scanning the package...", "Reading product name, strength, and pack size...", "Matching against medical catalogues & Jan Aushadhi rates..."],
  prescription: ["BillLens is reading your prescription...", "Translating dosage instructions into plain English...", "Calculating quantities from doctor's dosage...", "Estimating branded vs. Jan Aushadhi costs..."],
  search: ["BillLens is searching Indian medicine prices...", "BillLens is researching missing product details...", "Comparing pack sizes and unit prices..."],
};

export default function DynamicLoader({ mode, size = "card" }) {
  const steps = STEPS[mode] || STEPS.search;
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    setStep(0);
    setShown(true);
    let fade;
    const timer = setInterval(() => {
      setShown(false);
      fade = setTimeout(() => {
        setStep((n) => (n + 1) % steps.length);
        setShown(true);
      }, 300);
    }, 2200);
    return () => {
      clearInterval(timer);
      clearTimeout(fade);
    };
  }, [mode]);
  return (
    <div className={"dl dl-" + size}>
      <div className="dl-body">
        <span className="dl-icon" aria-hidden="true"><ScanLine size={size === "inline" ? 22 : 34} /></span>
        <p role="status" aria-live="polite" className={"dl-text transition-opacity duration-300 " + (shown ? "opacity-100" : "opacity-0")}>
          {steps[step % steps.length]}
        </p>
        <div className="dl-bar" aria-hidden="true"><i /></div>
        <small>This usually takes a few seconds.</small>
      </div>
    </div>
  );
}
