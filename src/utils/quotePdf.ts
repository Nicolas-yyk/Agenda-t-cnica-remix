import { jsPDF } from 'jspdf';
import {
  computeQuoteTotals,
  formatCurrencyBrl,
  type CompanyProfile,
  type Quote,
} from '../types/quotes';

function formatPtBrDate(iso: string): string {
  if (!iso) return '—';
  const parsed = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('pt-BR');
}

function getImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp')) {
    return 'WEBP';
  }
  return 'PNG';
}

async function getImageDimensions(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.width || 1, h: img.height || 1 });
    img.onerror = () => resolve({ w: 1, h: 1 });
    img.src = dataUrl;
  });
}

export async function buildQuotePdfBlob(
  quote: Quote,
  company: CompanyProfile
): Promise<{ blob: Blob; fileName: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;

  let y = 16;

  // Top accent bar (#2563EB)
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Header: Logo + Company info (left) & Quote Number / Dates (right)
  let logoWidthUsed = 0;
  let logoBottomY = y;

  if (company.logoDataUrl) {
    try {
      const dims = await getImageDimensions(company.logoDataUrl);
      const maxLogoW = 26;
      const maxLogoH = 22;
      const scale = Math.min(maxLogoW / dims.w, maxLogoH / dims.h);
      const drawW = dims.w * scale;
      const drawH = dims.h * scale;
      doc.addImage(
        company.logoDataUrl,
        getImageFormat(company.logoDataUrl),
        margin,
        y,
        drawW,
        drawH
      );
      logoWidthUsed = drawW + 5;
      logoBottomY = y + drawH;
    } catch {
      logoWidthUsed = 0;
    }
  }

  const companyX = margin + logoWidthUsed;
  const companyMaxW = 92 - logoWidthUsed * 0.4;

  doc.setTextColor(27, 31, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const compName = company.companyName.trim() || 'Orçamento de Serviços Técnicos';
  const nameLines = doc.splitTextToSize(compName, companyMaxW);
  doc.text(nameLines, companyX, y + 5);

  let compY = y + 5 + nameLines.length * 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 98, 112);

  if (company.companyDoc.trim()) {
    doc.text(`CPF/CNPJ: ${company.companyDoc.trim()}`, companyX, compY);
    compY += 4.5;
  }
  if (company.companyPhone.trim()) {
    doc.text(`Tel/WhatsApp: ${company.companyPhone.trim()}`, companyX, compY);
    compY += 4.5;
  }
  if (company.companyAddress.trim()) {
    const addrLines = doc.splitTextToSize(company.companyAddress.trim(), companyMaxW);
    doc.text(addrLines, companyX, compY);
    compY += addrLines.length * 4.2;
  }

  // Right side: ORÇAMENTO block
  const rightX = pageWidth - margin;
  doc.setTextColor(31, 95, 214);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('ORÇAMENTO', rightX, y + 5, { align: 'right' });

  doc.setTextColor(27, 31, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(quote.number || 'ORC-001', rightX, y + 11.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 98, 112);
  doc.text(`Emissão: ${formatPtBrDate(quote.issueDate)}`, rightX, y + 17, { align: 'right' });
  doc.text(`Validade: ${formatPtBrDate(quote.validUntil)}`, rightX, y + 22, { align: 'right' });

  y = Math.max(logoBottomY, compY, y + 26) + 4;

  // Divider
  doc.setDrawColor(227, 230, 235);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Client section
  doc.setFillColor(245, 246, 248);
  const clientAddrLines = quote.clientAddress.trim()
    ? doc.splitTextToSize(`Endereço: ${quote.clientAddress.trim()}`, contentWidth - 8)
    : [];
  const clientBoxH = 17 + (quote.clientPhone.trim() ? 5 : 0) + clientAddrLines.length * 4.5;

  doc.roundedRect(margin, y, contentWidth, clientBoxH, 2.5, 2.5, 'F');
  let cy = y + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 95, 214);
  doc.text('CLIENTE', margin + 4, cy);

  cy += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(27, 31, 39);
  doc.text(quote.clientName.trim() || 'Cliente', margin + 4, cy);

  cy += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(75, 85, 99);
  if (quote.clientPhone.trim()) {
    doc.text(`Telefone / WhatsApp: ${quote.clientPhone.trim()}`, margin + 4, cy);
    cy += 4.8;
  }
  if (clientAddrLines.length > 0) {
    doc.text(clientAddrLines, margin + 4, cy);
  }

  y += clientBoxH + 8;

  // Services table header
  const colDescX = margin + 3;
  const colQtyX = margin + 116;
  const colUnitX = margin + 146;
  const colSubX = pageWidth - margin - 3;

  const drawTableHeader = (startY: number) => {
    doc.setFillColor(31, 95, 214);
    doc.roundedRect(margin, startY, contentWidth, 8.5, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Serviço / Material', colDescX, startY + 5.8);
    doc.text('Qtd.', colQtyX, startY + 5.8, { align: 'right' });
    doc.text('Valor Unit.', colUnitX, startY + 5.8, { align: 'right' });
    doc.text('Subtotal', colSubX, startY + 5.8, { align: 'right' });
    return startY + 10;
  };

  y = drawTableHeader(y);

  quote.items.forEach((item, index) => {
    const descLines = doc.splitTextToSize(item.description.trim() || 'Serviço', 92);
    const rowH = Math.max(8.5, descLines.length * 4.5 + 4);

    if (y + rowH > pageHeight - 45) {
      doc.addPage();
      y = 18;
      y = drawTableHeader(y);
    }

    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y - 1, contentWidth, rowH, 'F');
    }

    const qty = Math.max(0, Number(item.quantity) || 0);
    const unit = Math.max(0, Number(item.unitPrice) || 0);
    const sub = qty * unit;

    doc.setTextColor(27, 31, 39);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(descLines, colDescX, y + 4.5);
    doc.text(String(qty), colQtyX, y + 4.5, { align: 'right' });
    doc.text(formatCurrencyBrl(unit), colUnitX, y + 4.5, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatCurrencyBrl(sub), colSubX, y + 4.5, { align: 'right' });

    doc.setDrawColor(235, 238, 242);
    doc.setLineWidth(0.25);
    doc.line(margin, y + rowH - 1, pageWidth - margin, y + rowH - 1);

    y += rowH;
  });

  y += 6;

  // Totals box
  const { subtotal, discount, total } = computeQuoteTotals(quote.items, quote.discount);
  if (y + 34 > pageHeight - 25) {
    doc.addPage();
    y = 20;
  }

  const totalBoxW = 78;
  const totalBoxX = pageWidth - margin - totalBoxW;
  const totalBoxH = discount > 0 ? 25 : 17;

  doc.setFillColor(245, 246, 248);
  doc.roundedRect(totalBoxX, y, totalBoxW, totalBoxH, 2, 2, 'F');

  let ty = y + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(75, 85, 99);
  doc.text('Subtotal:', totalBoxX + 4, ty);
  doc.text(formatCurrencyBrl(subtotal), totalBoxX + totalBoxW - 4, ty, { align: 'right' });

  if (discount > 0) {
    ty += 5.5;
    doc.text('Desconto:', totalBoxX + 4, ty);
    doc.text(`- ${formatCurrencyBrl(discount)}`, totalBoxX + totalBoxW - 4, ty, {
      align: 'right',
    });
  }

  ty += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(31, 95, 214);
  doc.text('TOTAL:', totalBoxX + 4, ty);
  doc.text(formatCurrencyBrl(total), totalBoxX + totalBoxW - 4, ty, { align: 'right' });

  y += totalBoxH + 10;

  // Notes / conditions
  if (quote.notes.trim()) {
    const notesLines = doc.splitTextToSize(quote.notes.trim(), contentWidth - 4);
    const notesH = notesLines.length * 4.5 + 10;
    if (y + notesH > pageHeight - 28) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(27, 31, 39);
    doc.text('Observações e Condições:', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    doc.text(notesLines, margin, y);
    y += notesLines.length * 4.5 + 8;
  }

  // Signature area near bottom
  const sigY = Math.max(y + 12, pageHeight - 28);
  if (sigY < pageHeight - 10) {
    doc.setDrawColor(180, 188, 199);
    doc.setLineWidth(0.35);
    doc.line(margin, sigY, margin + 75, sigY);
    doc.line(pageWidth - margin - 75, sigY, pageWidth - margin, sigY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(107, 114, 128);
    doc.text(company.companyName.trim() || 'Responsável Técnico', margin + 37.5, sigY + 4.5, {
      align: 'center',
    });
    doc.text(quote.clientName.trim() || 'Aprovação do Cliente', pageWidth - margin - 37.5, sigY + 4.5, {
      align: 'center',
    });
  }

  const safeFileNum = (quote.number || 'orcamento').replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName = `${safeFileNum}.pdf`;
  const blob = doc.output('blob');
  return { blob, fileName };
}

export async function generateQuotePdf(
  quote: Quote,
  company: CompanyProfile
): Promise<void> {
  const { blob, fileName } = await buildQuotePdfBlob(quote, company);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

