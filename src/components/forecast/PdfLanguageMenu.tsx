import React from "react";
import { ChevronDown, FileText, Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PdfLanguage } from "@/lib/purchaseOrderPdf";

export const PDF_LANGUAGE_LABELS: Record<PdfLanguage, string> = {
  ro: "Română",
  it: "Italiano",
  en: "English",
};

interface Props {
  onSelect: (language: PdfLanguage) => void;
  disabled?: boolean;
  busy?: boolean;
  label?: string;
  size?: ButtonProps["size"];
  icon?: React.ElementType;
}

/** Lets the buyer choose the supplier's language for each individual PDF export. */
const PdfLanguageMenu: React.FC<Props> = ({ onSelect, disabled = false, busy = false, label = "PDF", size, icon: Icon = FileText }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" size={size} disabled={disabled || busy} onClick={(event) => event.stopPropagation()}>
        {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Icon className="h-4 w-4 mr-2" />}
        {label}<ChevronDown className="h-3.5 w-3.5 ml-1" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
      <DropdownMenuLabel>Limba documentului</DropdownMenuLabel>
      {(Object.keys(PDF_LANGUAGE_LABELS) as PdfLanguage[]).map((language) => (
        <DropdownMenuItem key={language} onSelect={() => onSelect(language)}>
          {PDF_LANGUAGE_LABELS[language]}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

export default PdfLanguageMenu;
