'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconBox,
  IconCopy,
  IconFileDescription,
  IconFileTypePdf,
  IconPlus,
  IconSearch,
  IconSend,
  IconTrash,
} from '@tabler/icons-react';
import {
  CRM_BTN,
  CRM_CARD,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT_SM,
  CrmBadge,
  CrmDrawer,
  CrmEmptyState,
  CrmErrorBanner,
  CrmPageTabs,
  CrmSegmentSwitch,
  crmFetchJson,
  formatCrmDate,
  type CrmSegmentValue,
} from '@/components/crm/CrmUiKit';
import {
  getProductCategoryLabel,
  getQuoteStatusLabel,
  getQuoteStatusTone,
  getSegmentLabel,
  getSegmentTone,
} from '@/components/crm/crm-ui.labels';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { LoadingButton } from '@/components/ui/Loading';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { calculateQuoteTotals } from '@/lib/portable/crm-calculator';
import { formatVND } from '@/lib/portable/currency-utils';
import { pickLocalizedText } from '@/lib/portable/i18n-engine';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface QuoteRow {
  id: number;
  quoteCode: string;
  versionNo: number;
  customerSegment: CrmSegmentValue;
  accountName: string;
  title: string;
  status: string;
  issueDate: string;
  validUntil: string;
  effectiveDiscountPercent: number;
  totalAmount: number;
  grossMarginPercent?: number;
  matchedPolicyCode: string | null;
}

interface ProductRow {
  id: number;
  sku: string;
  name: string;
  nameEn: string | null;
  categoryName: string;
  applicableSegment: 'ALL' | 'B2B' | 'B2C';
  billingCycle: string;
  unit: string;
  unitPrice: number;
  costPrice?: number | null;
  defaultTaxRate: number;
}

interface AccountOption {
  id: number;
  accountCode: string;
  name: string;
}

interface DraftLine {
  productId: number | null;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
}

export default function CrmQuotesPage() {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { selectedBranchId, selectedYear, hasPermission } = usePortalAuth();
  const { isKeyLocked, runLocked } = useActionLock();

  const [tab, setTab] = useState<'quotes' | 'products'>('quotes');
  const [segment, setSegment] = useState<CrmSegmentValue>('B2B');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Quote Drawer
  const [quoteDrawerOpen, setQuoteDrawerOpen] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [qAccountId, setQAccountId] = useState('');
  const [qTitle, setQTitle] = useState('');
  const [qIssueDate, setQIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [qValidUntil, setQValidUntil] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [qExtraDisc, setQExtraDisc] = useState(0);
  const defaultUnit = isEn ? 'Package' : 'Gói';
  const [qLines, setQLines] = useState<DraftLine[]>([
    { productId: null, itemName: '', unit: defaultUnit, quantity: 1, unitPrice: 0, discountPercent: 0, taxRate: 10 },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  // Create Product Drawer
  const [prodDrawerOpen, setProdDrawerOpen] = useState(false);
  const [pSku, setPSku] = useState('');
  const [pName, setPName] = useState('');
  const [pNameEn, setPNameEn] = useState('');
  const [pCategory, setPCategory] = useState('SOFTWARE');
  const [pUnit, setPUnit] = useState(defaultUnit);
  const [pPrice, setPPrice] = useState('');
  const [pCost, setPCost] = useState('');
  const [pTax, setPTax] = useState('10');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('segment', segment);
      qs.set('limit', '50');
      if (selectedBranchId) qs.set('branchId', String(selectedBranchId));
      if (selectedYear !== null) qs.set('year', String(selectedYear));

      const [qRes, pRes] = await Promise.all([
        crmFetchJson<QuoteRow[]>(`/api/v1/crm/quotes?${qs.toString()}`),
        crmFetchJson<ProductRow[]>(`/api/v1/crm/products?segment=${segment}`),
      ]);
      setQuotes(qRes.data);
      setProducts(pRes.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load data' : 'Không tải được dữ liệu Báo giá / Sản phẩm.');
    } finally {
      setLoading(false);
    }
  }, [segment, selectedBranchId, selectedYear, isEn]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filteredQuotes = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return quotes.filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.quoteCode.toLowerCase().includes(q) ||
        row.title.toLowerCase().includes(q) ||
        row.accountName.toLowerCase().includes(q)
      );
    });
  }, [quotes, statusFilter, searchInput]);

  const filteredProducts = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.nameEn ?? '').toLowerCase().includes(q),
    );
  }, [products, searchInput]);

  const openQuoteDrawer = async () => {
    setFormError(null);
    setQuoteDrawerOpen(true);
    try {
      const accRes = await crmFetchJson<AccountOption[]>(`/api/v1/crm/accounts?segment=${segment}&limit=100`);
      setAccounts(accRes.data);
      if (accRes.data[0] && !qAccountId) setQAccountId(String(accRes.data[0].id));
    } catch {
      setAccounts([]);
    }
  };

  const liveTotals = calculateQuoteTotals(
    qLines.map((l) => ({
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountPercent: l.discountPercent,
      taxRate: l.taxRate,
    })),
    qExtraDisc,
  );

  const handleCreateQuote = async () => {
    await runLocked(async () => {
      setFormError(null);
      try {
        await crmFetchJson('/api/v1/crm/quotes', {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId || undefined,
            accountId: Number(qAccountId),
            title: qTitle.trim(),
            issueDate: qIssueDate,
            validUntil: qValidUntil,
            extraDiscountPercent: qExtraDisc,
            items: qLines.filter((l) => l.itemName.trim().length > 0),
          }),
        });
        setQuoteDrawerOpen(false);
        setQTitle('');
        await loadData();
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : isEn ? 'Create quote failed' : 'Tạo báo giá thất bại.');
      }
    }, 'create-quote');
  };

  const handleSubmitQuote = async (id: number) => {
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/quotes/${id}/submit`, { method: 'POST' });
        await loadData();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Submit failed' : 'Gửi duyệt báo giá thất bại.');
      }
    }, `submit-quote-${id}`);
  };

  const handleReviseQuote = async (id: number) => {
    await runLocked(async () => {
      try {
        await crmFetchJson(`/api/v1/crm/quotes/${id}/revise`, { method: 'POST' });
        await loadData();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : isEn ? 'Revise failed' : 'Tạo phiên bản mới thất bại.');
      }
    }, `revise-quote-${id}`);
  };

  const handleCreateProduct = async () => {
    await runLocked(async () => {
      setFormError(null);
      try {
        await crmFetchJson('/api/v1/crm/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: pSku.trim(),
            name: pName.trim(),
            nameEn: pNameEn.trim() || null,
            categoryName: pCategory,
            applicableSegment: segment,
            unit: pUnit.trim() || defaultUnit,
            unitPrice: Number(pPrice || 0),
            costPrice: pCost ? Number(pCost) : null,
            defaultTaxRate: Number(pTax || 10),
          }),
        });
        setProdDrawerOpen(false);
        setPSku('');
        setPName('');
        setPNameEn('');
        setPPrice('');
        setPCost('');
        await loadData();
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : isEn ? 'Create product failed' : 'Thêm sản phẩm thất bại.');
      }
    }, 'create-product');
  };

  const canWriteQuote = hasPermission('crm.quotes.write');
  const canManageProducts = hasPermission('crm.products.manage');
  const canViewMargin = hasPermission('crm.quotes.view_margin');

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEn ? 'Products & Quotations' : 'Danh mục Sản phẩm & Báo giá'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEn
              ? 'Multi-version quotations with dynamic discount approval policies & A4 PDF export.'
              : 'Lập báo giá đa phiên bản (v1/v2), áp dụng Chính sách Ngưỡng duyệt linh hoạt & xuất PDF A4.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CrmSegmentSwitch value={segment} onChange={setSegment} />
          {tab === 'quotes' && canWriteQuote && (
            <button type="button" onClick={() => void openQuoteDrawer()} className={CRM_BTN.primary}>
              <IconPlus size={15} />
              {isEn ? `New ${segment} Quote` : `Lập Báo giá ${segment}`}
            </button>
          )}
          {tab === 'products' && canManageProducts && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setProdDrawerOpen(true);
              }}
              className={CRM_BTN.primary}
            >
              <IconPlus size={15} />
              {isEn ? 'Add Product' : 'Thêm Sản phẩm'}
            </button>
          )}
        </div>
      </div>

      <CrmPageTabs
        value={tab}
        onChange={setTab}
        options={[
          { key: 'quotes', label: isEn ? `Quotations (${quotes.length})` : `Báo giá (${quotes.length})` },
          { key: 'products', label: isEn ? `Catalog (${products.length})` : `Sản phẩm (${products.length})` },
        ]}
      />

      {/* Filter & Search Toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${CRM_CARD} p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'quotes' ? (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={CRM_SELECT_SM}
              aria-label={isEn ? 'Filter by quote status' : 'Lọc theo trạng thái báo giá'}
            >
              <option value="">{isEn ? 'All Statuses' : 'Mọi trạng thái'}</option>
              <option value="DRAFT">{getQuoteStatusLabel('DRAFT', isEn)}</option>
              <option value="PENDING_APPROVAL">{getQuoteStatusLabel('PENDING_APPROVAL', isEn)}</option>
              <option value="APPROVED">{getQuoteStatusLabel('APPROVED', isEn)}</option>
              <option value="SENT">{getQuoteStatusLabel('SENT', isEn)}</option>
              <option value="ACCEPTED">{getQuoteStatusLabel('ACCEPTED', isEn)}</option>
              <option value="REJECTED">{getQuoteStatusLabel('REJECTED', isEn)}</option>
            </select>
          ) : (
            <span className="text-xs text-slate-500">
              {isEn ? `Showing ${filteredProducts.length} items` : `Hiển thị ${filteredProducts.length} sản phẩm / dịch vụ`}
            </span>
          )}
        </div>
        <div className="relative w-full sm:w-72">
          <IconSearch
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              tab === 'quotes'
                ? isEn
                  ? 'Search quote code, title, customer...'
                  : 'Tìm mã báo giá, tiêu đề, khách hàng...'
                : isEn
                  ? 'Search SKU, product name...'
                  : 'Tìm SKU, tên sản phẩm / dịch vụ...'
            }
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {error && <CrmErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading ? (
        <SkeletonTable rows={6} columns={7} />
      ) : tab === 'quotes' ? (
        filteredQuotes.length === 0 ? (
          <CrmEmptyState
            icon={<IconFileDescription size={20} />}
            title={isEn ? `No ${segment} quotations yet` : `Chưa có Báo giá ${segment} nào`}
            description={
              isEn
                ? 'Create a quotation from your product catalog and route discounts automatically.'
                : 'Tạo báo giá từ danh mục sản phẩm — hệ thống tự áp dụng chính sách ngưỡng duyệt đã thiết lập.'
            }
            action={
              canWriteQuote ? (
                <button type="button" onClick={() => void openQuoteDrawer()} className={CRM_BTN.primary}>
                  <IconPlus size={15} />
                  {isEn ? `New ${segment} Quote` : `Lập Báo giá ${segment}`}
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className={`overflow-x-auto ${CRM_CARD}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="px-4 py-3">{isEn ? 'Code' : 'Mã BG'}</th>
                  <th className="px-4 py-3">{isEn ? 'Title & Customer' : 'Tiêu đề & Khách hàng'}</th>
                  <th className="px-4 py-3 text-right">{isEn ? 'Discount' : 'Chiết khấu'}</th>
                  <th className="px-4 py-3 text-right">{isEn ? 'Grand Total' : 'Tổng thanh toán'}</th>
                  {canViewMargin && <th className="px-4 py-3 text-right">{isEn ? 'Margin' : 'Biên LN'}</th>}
                  <th className="px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                  <th className="px-4 py-3 text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuotes.map((q) => (
                  <tr key={q.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      <div>{q.quoteCode}</div>
                      <div className="text-[11px] font-normal text-slate-400">
                        v{q.versionNo} · {formatCrmDate(q.validUntil)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{q.title}</div>
                      <div className="text-xs text-slate-500">{q.accountName}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-medium tabular-nums">
                      {q.effectiveDiscountPercent}%
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                      {formatVND(q.totalAmount)}
                    </td>
                    {canViewMargin && (
                      <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums text-emerald-600">
                        {q.grossMarginPercent !== undefined ? `${q.grossMarginPercent}%` : '—'}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <CrmBadge
                        label={getQuoteStatusLabel(q.status, isEn)}
                        tone={getQuoteStatusTone(q.status)}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canWriteQuote && (q.status === 'DRAFT' || q.status === 'REJECTED') && (
                          <LoadingButton
                            type="button"
                            isLoading={isKeyLocked(`submit-quote-${q.id}`)}
                            icon={<IconSend size={13} />}
                            onClick={() => void handleSubmitQuote(q.id)}
                            className={CRM_BTN.subtle}
                          >
                            {isEn ? 'Submit' : 'Trình duyệt'}
                          </LoadingButton>
                        )}
                        {canWriteQuote &&
                          ['SENT', 'REJECTED', 'DECLINED', 'EXPIRED', 'APPROVED'].includes(q.status) && (
                            <LoadingButton
                              type="button"
                              isLoading={isKeyLocked(`revise-quote-${q.id}`)}
                              icon={<IconCopy size={13} />}
                              onClick={() => void handleReviseQuote(q.id)}
                              className={CRM_BTN.subtleSlate}
                              title={isEn ? 'Create new version' : 'Tạo phiên bản mới'}
                            >
                              v{q.versionNo + 1}
                            </LoadingButton>
                          )}
                        <a
                          href={`/api/v1/crm/quotes/${q.id}/pdf?locale=${locale}`}
                          className={CRM_BTN.subtleSlate}
                        >
                          <IconFileTypePdf size={14} className="text-rose-600" />
                          PDF
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredProducts.length === 0 ? (
        <CrmEmptyState
          icon={<IconBox size={20} />}
          title={isEn ? 'No products or services found' : 'Chưa có Sản phẩm / Dịch vụ nào'}
          description={
            isEn
              ? 'Add products or service packages to build quotations quickly.'
              : 'Thêm sản phẩm hoặc gói dịch vụ để sử dụng nhanh khi lập báo giá.'
          }
          action={
            canManageProducts ? (
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setProdDrawerOpen(true);
                }}
                className={CRM_BTN.primary}
              >
                <IconPlus size={15} />
                {isEn ? 'Add Product' : 'Thêm Sản phẩm'}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`overflow-x-auto ${CRM_CARD}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">{isEn ? 'Product / Service' : 'Sản phẩm / Dịch vụ'}</th>
                <th className="px-4 py-3">{isEn ? 'Segment' : 'Phân khúc'}</th>
                <th className="px-4 py-3">{isEn ? 'Unit' : 'ĐVT'}</th>
                <th className="px-4 py-3 text-right">{isEn ? 'List Price' : 'Giá niêm yết'}</th>
                {canViewMargin && <th className="px-4 py-3 text-right">{isEn ? 'Cost Price' : 'Giá vốn'}</th>}
                <th className="px-4 py-3 text-right">VAT</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{p.sku}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {pickLocalizedText(locale, p.name, p.nameEn)}
                    <div className="text-xs font-normal text-slate-500">
                      {getProductCategoryLabel(p.categoryName, isEn)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <CrmBadge
                      label={getSegmentLabel(p.applicableSegment, isEn)}
                      tone={getSegmentTone(p.applicableSegment)}
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{p.unit}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                    {formatVND(p.unitPrice)}
                  </td>
                  {canViewMargin && (
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-500">
                      {p.costPrice !== undefined && p.costPrice !== null ? formatVND(p.costPrice) : '—'}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-600">
                    {p.defaultTaxRate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Quote Drawer */}
      <CrmDrawer
        isOpen={quoteDrawerOpen}
        onClose={() => setQuoteDrawerOpen(false)}
        maxWidthClass="max-w-2xl"
        title={isEn ? `Create ${segment} Quotation` : `Lập Báo giá ${segment}`}
        footer={
          <>
            <button type="button" onClick={() => setQuoteDrawerOpen(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-quote')}
              onClick={() => void handleCreateQuote()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save Draft Quote' : 'Lưu Báo giá Nháp'}
            </LoadingButton>
          </>
        }
      >
        {formError && <CrmErrorBanner message={formError} />}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Customer *' : 'Khách hàng *'}</label>
            <select
              value={qAccountId}
              onChange={(e) => setQAccountId(e.target.value)}
              className={CRM_INPUT}
            >
              <option value="">{isEn ? '-- Select --' : '-- Chọn khách hàng --'}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountCode} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Title *' : 'Tiêu đề báo giá *'}</label>
            <input
              type="text"
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Issue Date' : 'Ngày lập'}</label>
            <input
              type="date"
              value={qIssueDate}
              onChange={(e) => setQIssueDate(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Valid Until' : 'Hiệu lực đến'}</label>
            <input
              type="date"
              value={qValidUntil}
              onChange={(e) => setQValidUntil(e.target.value)}
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Extra Discount (%)' : 'CK thêm tổng (%)'}</label>
            <input
              type="number"
              min="0"
              max="100"
              value={qExtraDisc}
              onChange={(e) => setQExtraDisc(Number(e.target.value || 0))}
              className={CRM_INPUT}
            />
          </div>
        </div>

        {/* Line Items */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">
              {isEn ? 'Line Items' : 'Hạng mục Báo giá'}
            </span>
            <button
              type="button"
              onClick={() =>
                setQLines((prev) => [
                  ...prev,
                  { productId: null, itemName: '', unit: defaultUnit, quantity: 1, unitPrice: 0, discountPercent: 0, taxRate: 10 },
                ])
              }
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              + {isEn ? 'Add Line' : 'Thêm dòng'}
            </button>
          </div>
          {qLines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
              <select
                value={line.productId ?? ''}
                onChange={(e) => {
                  const pid = Number(e.target.value);
                  const prod = products.find((p) => p.id === pid);
                  setQLines((prev) =>
                    prev.map((item, i) =>
                      i === idx
                        ? prod
                          ? {
                              ...item,
                              productId: prod.id,
                              itemName: prod.name,
                              unit: prod.unit,
                              unitPrice: prod.unitPrice,
                              taxRate: prod.defaultTaxRate,
                            }
                          : { ...item, productId: null }
                        : item,
                    ),
                  );
                }}
                aria-label={isEn ? 'Catalog product' : 'Chọn sản phẩm'}
                className="col-span-5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
              >
                <option value="">{isEn ? 'Custom item...' : 'Chọn từ danh mục...'}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={line.itemName}
                onChange={(e) =>
                  setQLines((prev) => prev.map((it, i) => (i === idx ? { ...it, itemName: e.target.value } : it)))
                }
                placeholder={isEn ? 'Item name' : 'Tên hạng mục'}
                className="col-span-6 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => setQLines((prev) => prev.filter((_, i) => i !== idx))}
                aria-label={isEn ? 'Remove line' : 'Xóa dòng'}
                title={isEn ? 'Remove line' : 'Xóa dòng'}
                className="col-span-1 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <IconTrash size={14} />
              </button>
              <div className="col-span-3">
                <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                  {isEn ? 'Qty' : 'Số lượng'}
                </label>
                <input
                  type="number"
                  min="1"
                  value={line.quantity}
                  onChange={(e) =>
                    setQLines((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value || 1) } : it)))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                />
              </div>
              <div className="col-span-4">
                <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                  {isEn ? 'Unit Price (VND)' : 'Đơn giá (₫)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={line.unitPrice}
                  onChange={(e) =>
                    setQLines((prev) => prev.map((it, i) => (i === idx ? { ...it, unitPrice: Number(e.target.value || 0) } : it)))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">CK (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={line.discountPercent}
                  onChange={(e) =>
                    setQLines((prev) => prev.map((it, i) => (i === idx ? { ...it, discountPercent: Number(e.target.value || 0) } : it)))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                />
              </div>
              <div className="col-span-3">
                <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">VAT (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={line.taxRate}
                  onChange={(e) =>
                    setQLines((prev) => prev.map((it, i) => (i === idx ? { ...it, taxRate: Number(e.target.value || 0) } : it)))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Live Summary */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
          <div className="flex justify-between">
            <span>{isEn ? 'Subtotal:' : 'Tạm tính:'}</span>
            <span>{formatVND(liveTotals.subtotalAmount)}</span>
          </div>
          <div className="mt-1 flex justify-between text-amber-600">
            <span>{isEn ? 'Effective Discount:' : 'Chiết khấu hiệu dụng:'}</span>
            <span>
              -{formatVND(liveTotals.lineDiscountTotal + liveTotals.extraDiscountAmount)} ({liveTotals.effectiveDiscountPercent}%)
            </span>
          </div>
          <div className="mt-1 flex justify-between">
            <span>VAT:</span>
            <span>{formatVND(liveTotals.taxAmount)}</span>
          </div>
          <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
            <span>{isEn ? 'Grand Total:' : 'Tổng thanh toán:'}</span>
            <span className="text-blue-600">{formatVND(liveTotals.totalAmount)}</span>
          </div>
        </div>
      </CrmDrawer>

      {/* Create Product Drawer */}
      <CrmDrawer
        isOpen={prodDrawerOpen}
        onClose={() => setProdDrawerOpen(false)}
        title={isEn ? 'Add Product / Service' : 'Thêm Sản phẩm / Dịch vụ'}
        footer={
          <>
            <button type="button" onClick={() => setProdDrawerOpen(false)} className={CRM_BTN.secondary}>
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <LoadingButton
              type="button"
              isLoading={isKeyLocked('create-product')}
              onClick={() => void handleCreateProduct()}
              className={CRM_BTN.primary}
            >
              {isEn ? 'Save Product' : 'Lưu Sản phẩm'}
            </LoadingButton>
          </>
        }
      >
        {formError && <CrmErrorBanner message={formError} />}
        <div>
          <label className={CRM_LABEL}>SKU *</label>
          <input type="text" value={pSku} onChange={(e) => setPSku(e.target.value)} className={CRM_INPUT} />
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Product Name (VI) *' : 'Tên sản phẩm (VI) *'}</label>
          <input type="text" value={pName} onChange={(e) => setPName(e.target.value)} className={CRM_INPUT} />
        </div>
        <div>
          <label className={CRM_LABEL}>{isEn ? 'Product Name (EN)' : 'Tên tiếng Anh (EN)'}</label>
          <input type="text" value={pNameEn} onChange={(e) => setPNameEn(e.target.value)} className={CRM_INPUT} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Category' : 'Nhóm hàng'}</label>
            <select value={pCategory} onChange={(e) => setPCategory(e.target.value)} className={CRM_INPUT}>
              <option value="SOFTWARE">{getProductCategoryLabel('SOFTWARE', isEn)}</option>
              <option value="SERVICE">{getProductCategoryLabel('SERVICE', isEn)}</option>
              <option value="HARDWARE">{getProductCategoryLabel('HARDWARE', isEn)}</option>
              <option value="SUBSCRIPTION">{getProductCategoryLabel('SUBSCRIPTION', isEn)}</option>
              <option value="CONSULTING">{getProductCategoryLabel('CONSULTING', isEn)}</option>
              <option value="TRAINING">{getProductCategoryLabel('TRAINING', isEn)}</option>
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Unit' : 'ĐVT'}</label>
            <input type="text" value={pUnit} onChange={(e) => setPUnit(e.target.value)} className={CRM_INPUT} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Unit Price (₫)' : 'Giá bán (₫)'}</label>
            <input type="number" min="0" value={pPrice} onChange={(e) => setPPrice(e.target.value)} className={CRM_INPUT} />
          </div>
          <div>
            <label className={CRM_LABEL}>{isEn ? 'Cost Price (₫)' : 'Giá vốn (₫)'}</label>
            <input type="number" min="0" value={pCost} onChange={(e) => setPCost(e.target.value)} className={CRM_INPUT} />
          </div>
          <div>
            <label className={CRM_LABEL}>VAT (%)</label>
            <input type="number" min="0" max="100" value={pTax} onChange={(e) => setPTax(e.target.value)} className={CRM_INPUT} />
          </div>
        </div>
      </CrmDrawer>
    </div>
  );
}
