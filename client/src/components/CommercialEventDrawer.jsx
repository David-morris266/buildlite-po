import { useEffect, useMemo, useState } from 'react';
import PODrawerShell from './PODrawerShell';
import { listPOs } from '../api';
import { formatPoDate, formatPoDateTime, formatMoney } from './poDrawerHelpers';
import {
  COMMERCIAL_EVENT_STATUSES,
  COMMERCIAL_EVENT_TYPES,
  getCommercialEventCategoryMeta,
  getCommercialEventRecoveryStatusMeta,
  getCommercialEventResponsibilityMeta,
  getCommercialEventStatusMeta,
  getCommercialEventSubcategoryMeta,
  getCommercialEventTypeMeta,
  isCommercialEventEditable,
  listCommercialEventCategoryOptions,
  listCommercialEventResponsibilityOptions,
  listCommercialEventTypeOptions,
  listCommercialEventVatTreatmentOptions,
  canCloseCommercialEvent,
  canSubmitCommercialEvent,
  isDirectRecoveryCommercialEvent,
} from '../commercialEvents/commercialEventTypes';
import {
  createCommercialEvent,
  updateCommercialEventDraft,
  submitCommercialEvent,
  approveCommercialEvent,
  rejectCommercialEvent,
  closeCommercialEvent,
  createLinkedRecoveryFromOrigin,
  markPotentialContraChargeNotRequired,
  getCommercialEventById,
  updateCommercialEventExpectedLiability,
} from '../commercialEvents/commercialEventStore';
import { getCommercialEventAuditActionLabel } from '../commercialEvents/commercialEventPackageValue';
import {
  getLinkedCommercialEvent,
  hasLinkedRecovery,
  canFlagRecoverFromOtherSubcontractor,
} from '../commercialEvents/commercialEventRecovery';
import { getLinkedEventNavigationLabel } from '../commercialEvents/commercialEventNavigation';
import {
  buildRecoveryPackageOptions,
  formatRecoveryPackageOptionLabel,
} from '../commercialEvents/commercialEventRecoveryPackages';
import {
  canEditPotentialContraFields,
  canShowPotentialContraBanner,
  isRecoveryCommercialEvent,
} from '../commercialEvents/commercialEventRegisterBadges';
import {
  COMMERCIAL_EVENT_FINANCIAL_TREATMENTS,
  formatRecoverableDeductionDisplayValue,
  normalizeRecoverableDeductionStoredValue,
  isRecoverableDeductionFinancialTreatment,
  listCommercialEventFinancialTreatmentOptions,
} from '../commercialEvents/commercialEventFinancialTreatment';
import CommercialEventExpectedLiabilityPanel from './CommercialEventExpectedLiabilityPanel';
import VariationOrderDrawer from './VariationOrderDrawer';
import { createVariationOrderFromCommercialEvent, listVariationOrders } from '../api/variationOrders';
import { createVariationAccountForecastFromCommercialEvent, listVariationAccount } from '../api/variationAccounts';
import { getAccountCostCodes } from '../api/packages';
import { canCreateVariationOrder, formatVariationOrderReference, variationOrderStatusLabel } from '../variationOrders/variationOrderPresentation';
import {
  getCommercialEventRecoveryPresentation,
  getRecoveryCommercialStatusForPresentation,
} from '../commercialEvents/commercialEventRecoveryOverlay';
import { useBuildLitePrincipal } from '../auth/BuildLiteAuthProvider';

const EMPTY_FORM = {
  eventType: COMMERCIAL_EVENT_TYPES.variation.key,
  category: 'commercial',
  subcategory: 'scopeChange',
  responsibility: 'commercial',
  description: '',
  value: '',
  financialTreatment: COMMERCIAL_EVENT_FINANCIAL_TREATMENTS.recoverableDeduction.key,
  vatTreatment: 'standard',
  dateRaised: new Date().toISOString().slice(0, 10),
  potentialContraCharge: false,
  potentialContraChargeNotes: '',
  recoveryCostCode: '',
};

function StatusBadge({ statusKey }) {
  const status = getCommercialEventStatusMeta(statusKey);
  return (
    <span className={`po-status-badge po-status-badge--${status.modifier}`}>
      {status.label}
    </span>
  );
}

function RecoveryStatusBadge({ recoveryStatusKey }) {
  const status = getCommercialEventRecoveryStatusMeta(recoveryStatusKey);
  return (
    <span className="po-status-badge po-status-badge--muted">{status.label}</span>
  );
}

function lockedEventMessage(event) {
  if (event?.status === COMMERCIAL_EVENT_STATUSES.draft.key) {
    return 'Draft event details can be corrected before submission.';
  }
  if (event?.status === COMMERCIAL_EVENT_STATUSES.submitted.key) {
    return 'Submitted event details are locked. Continue the event through the available workflow actions.';
  }
  if (event?.status === COMMERCIAL_EVENT_STATUSES.approved.key) {
    return 'Approved events are immutable. Create a reversing or correcting event to adjust committed value.';
  }
  const status=getCommercialEventStatusMeta(event?.status).label;
  return `${status} event details are locked.`;
}

function DrawerSection({ title, children, defaultOpen = true, tone = 'default' }) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={`po-ce-drawer__section po-ce-drawer__section--${tone}`}>
      <button
        type="button"
        className="po-ce-drawer__section-heading"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <h3>{title}</h3>
        <span className="po-ce-drawer__section-chevron" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open ? <div className="po-ce-drawer__section-body">{children}</div> : null}
    </section>
  );
}

function RelatedEventPanel({
  developmentId,
  event,
  actionLabel,
  onOpenLinked,
}) {
  const linked = getLinkedCommercialEvent(developmentId, event);
  if (!linked) {
    return (
      <div className="po-ce-drawer__linked-unavailable">
        <p className="po-ce-drawer__helper">
          Related commercial event is no longer available.
        </p>
      </div>
    );
  }

  const packageLabel = linked.supplierId
    ? `${linked.supplierId}${linked.costCode ? ` · ${linked.costCode}` : ''}`
    : linked.packageId || '—';

  return (
    <div className="po-ce-drawer__linked-summary">
      <dl className="po-ce-drawer__linked-facts">
        <div>
          <dt>Event</dt>
          <dd>{linked.eventNumber}</dd>
        </div>
        <div>
          <dt>Type</dt>
          <dd>{getCommercialEventTypeMeta(linked.eventType).label}</dd>
        </div>
        <div>
          <dt>Package</dt>
          <dd>{packageLabel}</dd>
        </div>
        <div>
          <dt>Value</dt>
          <dd className={Number(linked.value) < 0 ? 'po-ce-value--negative' : ''}>
            £{formatMoney(linked.value)}
          </dd>
        </div>
        <div>
          <dt>Commercial status</dt>
          <dd>
            <StatusBadge statusKey={linked.status} />
          </dd>
        </div>
        {isRecoveryCommercialEvent(linked) ? (
          <div>
            <dt>Recovery status</dt>
            <dd>
              <RecoveryStatusBadge recoveryStatusKey={linked.recoveryStatus} />
            </dd>
          </div>
        ) : null}
      </dl>
      <p className="po-ce-drawer__linked-description">{linked.description}</p>
      {onOpenLinked ? (
        <button
          type="button"
          className="po-ce-drawer__nav-action po-ce-drawer__nav-action--primary"
          onClick={() => onOpenLinked(linked)}
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export default function CommercialEventDrawer({
  open,
  mode = 'create',
  event,
  order,
  onClose,
  onSaved,
  onEdit = null,
  onLinkedRecoveryCreated = null,
  onNavigateToLinkedEvent = null,
  onOpenPackage = null,
  openPackageLabel = 'Open Package',
}) {
  const principal = useBuildLitePrincipal();
  const [form, setForm] = useState(EMPTY_FORM);
  const [workflowComment, setWorkflowComment] = useState('');
  const [errors, setErrors] = useState([]);
  const [expectedError, setExpectedError] = useState(null);
  const [expectedBusy, setExpectedBusy] = useState(false);
  const [expectedTick, setExpectedTick] = useState(0);
  const [createContraStep, setCreateContraStep] = useState(null);
  const [dismissStep, setDismissStep] = useState(false);
  const [dismissComment, setDismissComment] = useState('');
  const [recoveryPackageOptions, setRecoveryPackageOptions] = useState([]);
  const [selectedRecoveryPackageId, setSelectedRecoveryPackageId] = useState('');
  const [createContraComment, setCreateContraComment] = useState('');
  const [loadingPackages, setLoadingPackages] = useState(false);
  // PO-001 Slice 7B: governed codes of a contractual account (recoveries) and the development's
  // established codes (other events), for deliberate attribution on a multi-code account.
  const [accountCodes, setAccountCodes] = useState({ multiCode: false, codes: [], developmentCodes: [], loaded: false, error: '' });
  const [variationOrder, setVariationOrder] = useState(null);
  const [variationOrderOpen, setVariationOrderOpen] = useState(false);
  const [variationOrderBusy, setVariationOrderBusy] = useState(false);
  const [variationAccountItem, setVariationAccountItem] = useState(null);
  const [variationAccountOpen, setVariationAccountOpen] = useState(false);
  const [variationAccountForecast, setVariationAccountForecast] = useState('');
  const [variationAccountReason, setVariationAccountReason] = useState('');
  const [variationAccountBusy, setVariationAccountBusy] = useState(false);
  const [variationAccountError, setVariationAccountError] = useState('');

  const isCreate = mode === 'create';
  const isSiteCreator = isCreate && principal?.roleKey === 'site';
  const hasPermission = (permission) => Boolean(principal?.permissions?.includes(permission));
  const canDecideCommercialEvent = hasPermission('ce.approve');
  const canEditCommercialEvent = hasPermission('ce.edit');
  const canSubmitEvent = hasPermission('ce.submit');
  const canCloseEvent = hasPermission('ce.close');
  const canEditExpectedLiability = hasPermission('ce.expected_treatment');
  const canCreateRecovery = hasPermission('ce.edit');
  const canDismissRecovery = hasPermission('ce.recovery_write_off');
  const canCreateVariationAccount = hasPermission('variation_account.create');
  const canCreateVariationOrderAuthority = hasPermission('vo.create');

  const liveEvent = useMemo(() => {
    if (!event || !order?.developmentId) return event;
    return getCommercialEventById(order.developmentId, event.id) || event;
  }, [event, order?.developmentId, open, createContraStep, dismissStep, expectedTick]);

  const drawerEvent = liveEvent || event;
  const isRecoveryEvent = isRecoveryCommercialEvent(drawerEvent);
  const isDirectRecoveryEvent = isDirectRecoveryCommercialEvent(drawerEvent);
  const isContraChargeForm = form.eventType === COMMERCIAL_EVENT_TYPES.contraCharge.key;
  const isRecoverableDeductionForm =
    isContraChargeForm &&
    (isRecoveryEvent ||
      form.financialTreatment ===
        COMMERCIAL_EVENT_FINANCIAL_TREATMENTS.recoverableDeduction.key);
  // Product Owner decisions B and C: every event on a multi-code account needs a deliberate code
  // before submission. Recoveries choose among the account's codes; other events among the
  // development's established codes. Single-code and legacy accounts are unchanged.
  const isRecoveryCodeForm = isRecoverableDeductionForm || isRecoveryEvent;
  const requiresRecoveryCodeSelection = accountCodes.multiCode;
  // Recoveries use the account's own codes; other events any active, unique company code (PO, 14 Dec 2026).
  const selectableCodes = isRecoveryCodeForm ? accountCodes.codes : ((accountCodes.variationCodes || []).length ? accountCodes.variationCodes : (accountCodes.developmentCodes || []));
  const recoveryCodeConfirmed = drawerEvent?.costCodeSelection?.provenance === 'explicit' && Boolean(drawerEvent?.costCode);
  const submissionNeedsCode = accountCodes.multiCode && !recoveryCodeConfirmed;
  const editable =
    (isCreate || mode === 'edit') &&
    (!drawerEvent || isCommercialEventEditable(drawerEvent.status));
  const canEditPotentialContra = canEditPotentialContraFields(drawerEvent, editable);
  const canShowRecoverFromOtherOption =
    canEditPotentialContra &&
    canFlagRecoverFromOtherSubcontractor({ eventType: form.eventType }) &&
    (!drawerEvent || canFlagRecoverFromOtherSubcontractor(drawerEvent));
  const showPotentialContraBanner = canShowPotentialContraBanner(drawerEvent);
  const recoveryPresentation = isRecoveryEvent
    ? getCommercialEventRecoveryPresentation(liveEvent, liveEvent?.orderKey)
    : null;
  const recoveryComplete = Boolean(
    recoveryPresentation &&
    !recoveryPresentation.unavailable &&
    recoveryPresentation.remainingRecovery <= 0
  );
  const showRecoverySummary =
    isRecoveryEvent &&
    ['approved', 'closed'].includes(liveEvent?.status) &&
    !['closed', 'writtenOff', 'fullyRecovered'].includes(liveEvent?.recoveryStatus);

  const subcategoryOptions = useMemo(() => {
    const category = getCommercialEventCategoryMeta(form.category);
    return category.subcategories || [];
  }, [form.category]);

  useEffect(() => {
    if (!open) return;
    setErrors([]);
    setExpectedError(null);
    setWorkflowComment('');
    setCreateContraStep(null);
    setDismissStep(false);
    setDismissComment('');
    setCreateContraComment('');
    setSelectedRecoveryPackageId('');

    if (event && !isCreate) {
      const isExistingRecovery = isRecoveryCommercialEvent(event);
      const financialTreatment =
        event.financialTreatment ||
        (isExistingRecovery
          ? COMMERCIAL_EVENT_FINANCIAL_TREATMENTS.recoverableDeduction.key
          : event.eventType === COMMERCIAL_EVENT_TYPES.contraCharge.key
            ? COMMERCIAL_EVENT_FINANCIAL_TREATMENTS.contractAmendment.key
            : COMMERCIAL_EVENT_FINANCIAL_TREATMENTS.recoverableDeduction.key);

      setForm({
        eventType: event.eventType,
        category: event.category,
        subcategory: event.subcategory || '',
        responsibility: event.responsibility,
        description: event.description || '',
        value: isExistingRecovery
          ? String(formatRecoverableDeductionDisplayValue(event.value))
          : String(event.value ?? ''),
        financialTreatment,
        vatTreatment: event.vatTreatment || 'standard',
        dateRaised: event.dateRaised || new Date().toISOString().slice(0, 10),
        potentialContraCharge: Boolean(event.potentialContraCharge),
        potentialContraChargeNotes: event.potentialContraChargeNotes || '',
        // Only a confirmed (explicit) selection pre-fills; a display-code default never does.
        recoveryCostCode: event.costCodeSelection?.provenance === 'explicit' ? String(event.costCode || '') : '',
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        dateRaised: new Date().toISOString().slice(0, 10),
      });
    }
  }, [open, event, isCreate]);

  // A contractual account is keyed by its governing order (`…::po:<PO>`); legacy keys never are.
  const contractAccountKey = order?.identityBasis === 'contract' || String(order?.orderKey || drawerEvent?.packageId || '').includes('::po:');
  const accountPackageId = contractAccountKey ? (drawerEvent?.packageUuid || order?.packageId || null) : null;
  useEffect(() => {
    if (!open || !accountPackageId) { setAccountCodes({ multiCode: false, codes: [], developmentCodes: [], loaded: false, error: '' }); return undefined; }
    let active = true;
    getAccountCostCodes(accountPackageId)
      .then((result) => { if (active) setAccountCodes({ multiCode: result.multiCode, codes: result.codes || [], developmentCodes: result.developmentCodes || [], variationCodes: result.variationCodes || [], loaded: true, error: '' }); })
      .catch(() => { if (active) setAccountCodes({ multiCode: false, codes: [], developmentCodes: [], loaded: true, error: 'The subcontract account cost codes could not be loaded.' }); });
    return () => { active = false; };
  }, [open, accountPackageId]);

  useEffect(() => {
    let cancelled = false;
    if (!open || !drawerEvent?.id || !drawerEvent?.packageUuid) {
      setVariationOrder(null);
      return undefined;
    }
    listVariationOrders(drawerEvent.packageUuid)
      .then((items) => {
        if (!cancelled) setVariationOrder((items || []).find((item) => item.status !== 'rejected' && item.sourceCommercialEvents?.some((source) => source.id === drawerEvent.id)) || null);
      })
      .catch(() => { if (!cancelled) setVariationOrder(null); });
    return () => { cancelled = true; };
  }, [open, drawerEvent?.id, drawerEvent?.packageUuid]);

  useEffect(() => {
    let cancelled=false;
    setVariationAccountOpen(false);
    setVariationAccountForecast('');
    setVariationAccountReason('');
    setVariationAccountError('');
    if(!open||!drawerEvent?.id||!drawerEvent?.packageUuid){setVariationAccountItem(null);return undefined;}
    listVariationAccount(drawerEvent.packageUuid)
      .then(items=>{if(!cancelled)setVariationAccountItem((items||[]).find(item=>item.sourceCommercialEventId===drawerEvent.id)||null);})
      .catch(()=>{if(!cancelled)setVariationAccountItem(null);});
    return()=>{cancelled=true;};
  },[open,drawerEvent?.id,drawerEvent?.packageUuid]);

  async function handleCreateVariationAccountForecast() {
    setVariationAccountBusy(true);
    setVariationAccountError('');
    try {
      const item=await createVariationAccountForecastFromCommercialEvent(drawerEvent.id,{qsForecast:variationAccountForecast,reason:variationAccountReason});
      setVariationAccountItem(item);
      setVariationAccountOpen(false);
      onSaved?.(liveEvent);
    } catch(error) {
      setVariationAccountError(error.message||'Unable to create Variation Account forecast.');
    } finally { setVariationAccountBusy(false); }
  }

  function handleOpenVariationAccount() {
    onOpenPackage?.({initialTab:'variation-account',variationAccountTarget:{itemId:variationAccountItem.id,reference:variationAccountItem.reference}});
  }

  async function handleCreateVariationOrder() {
    setVariationOrderBusy(true);
    setErrors([]);
    try {
      const created = await createVariationOrderFromCommercialEvent(drawerEvent.id);
      setVariationOrder(created);
      setVariationOrderOpen(true);
    } catch (error) {
      if (error.body?.existingVariationOrder) {
        setVariationOrder(error.body.existingVariationOrder);
        setVariationOrderOpen(true);
      } else {
        setErrors([error.message || 'Unable to create Variation Order']);
      }
    } finally {
      setVariationOrderBusy(false);
    }
  }

  useEffect(() => {
    if (!open || createContraStep !== 'picker' || !order?.developmentId) return;

    let cancelled = false;
    setLoadingPackages(true);

    listPOs()
      .then((data) => {
        if (cancelled) return;
        const items = Array.isArray(data) ? data : data?.items || [];
        const options = buildRecoveryPackageOptions(
          order.developmentId,
          order.orderKey,
          items
        );
        setRecoveryPackageOptions(options);
        setSelectedRecoveryPackageId(options[0]?.orderKey || '');
      })
      .catch(() => {
        if (!cancelled) {
          setErrors(['Unable to load development packages for contra charge creation']);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPackages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, createContraStep, order?.developmentId, order?.orderKey]);

  function updateField(field, value) {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'category') {
        const category = getCommercialEventCategoryMeta(value);
        next.subcategory = category.subcategories?.[0]?.key || '';
      }
      if (field === 'eventType') {
        if (value === COMMERCIAL_EVENT_TYPES.contraCharge.key) {
          next.financialTreatment =
            COMMERCIAL_EVENT_FINANCIAL_TREATMENTS.recoverableDeduction.key;
          next.potentialContraCharge = false;
          next.potentialContraChargeNotes = '';
        }
      }
      if (
        field === 'value' &&
        isRecoveryEvent &&
        !isDirectRecoveryEvent &&
        !isRecoverableDeductionForm
      ) {
        const numeric = Number(value);
        if (Number.isFinite(numeric) && numeric > 0) {
          next.value = String(-Math.abs(numeric));
        }
      }
      return next;
    });
  }

  function buildPayload() {
    const payload = {
      packageId: order.orderKey,
      poNumber: order.poNumbers?.[0] || '',
      supplierId: order.supplierId || '',
      costCode: order.costCode || '',
      eventType: form.eventType,
      category: form.category,
      subcategory: form.subcategory,
      responsibility: form.responsibility,
      description: form.description,
      // PO-001 Slice 7B: an existing recovery is edited as a positive magnitude (as displayed);
      // it is stored signed, exactly as on create.
      value: !isCreate && isRecoveryEvent ? normalizeRecoverableDeductionStoredValue(form.value) : Number(form.value),
      vatTreatment: form.vatTreatment,
      dateRaised: form.dateRaised,
      potentialContraCharge: canShowRecoverFromOtherOption
        ? Boolean(form.potentialContraCharge)
        : undefined,
      potentialContraChargeNotes: canShowRecoverFromOtherOption
        ? form.potentialContraChargeNotes
        : undefined,
    };

    if (isSiteCreator) {
      return {
        packageId: payload.packageId,
        poNumber: payload.poNumber,
        supplierId: payload.supplierId,
        costCode: payload.costCode,
        eventType: COMMERCIAL_EVENT_TYPES.variation.key,
        category: payload.category,
        subcategory: payload.subcategory,
        responsibility: payload.responsibility,
        description: payload.description,
        dateRaised: payload.dateRaised,
      };
    }

    if (form.eventType === COMMERCIAL_EVENT_TYPES.contraCharge.key) {
      payload.financialTreatment = form.financialTreatment;
    }

    // PO-001 Slice 7B: on a multi-code account an event's code is a deliberate selection; the
    // package display code is never sent as if it were one.
    if (requiresRecoveryCodeSelection) {
      if (form.recoveryCostCode) {
        payload.costCode = form.recoveryCostCode;
        payload.selectCostCode = form.recoveryCostCode;
      } else {
        delete payload.costCode;
      }
    }

    return payload;
  }

  async function handleSaveDraft(submitEvent) {
    submitEvent.preventDefault();
    if (!order?.developmentId || !order?.orderKey) return;

    if (
      isRecoveryEvent &&
      !isDirectRecoveryEvent &&
      !isRecoverableDeductionForm &&
      normalizeRecoverableDeductionStoredValue(form.value) >= 0
    ) {
      setErrors(['Recovery contra charge value must remain negative']);
      return;
    }

    const payload = buildPayload();
    const cleanedPayload = Object.fromEntries(
      Object.entries(payload).filter(([, value]) => value !== undefined)
    );

    const result = await Promise.resolve(
      isCreate
        ? createCommercialEvent(order.developmentId, cleanedPayload)
        : updateCommercialEventDraft(order.developmentId, event.id, cleanedPayload)
    );

    if (!result.ok) {
      setErrors(result.errors || ['Unable to save event']);
      return;
    }

    onSaved?.(result.event);
    onClose?.();
  }

  async function runWorkflow(action) {
    if (!event || !order?.developmentId) return;
    const options = { comment: workflowComment };

    const handlers = {
      submit: () => submitCommercialEvent(order.developmentId, event.id, options),
      approve: () => approveCommercialEvent(order.developmentId, event.id, options),
      reject: () => rejectCommercialEvent(order.developmentId, event.id, options),
      close: () => closeCommercialEvent(order.developmentId, event.id, options),
    };

    const result = await Promise.resolve(handlers[action]?.());
    if (!result?.ok) {
      setErrors(result?.errors || ['Workflow action failed']);
      return;
    }

    onSaved?.(result.event);
    onClose?.();
  }

  async function handleExpectedLiabilityApply(intent) {
    if (!liveEvent || !order?.developmentId) return;
    setExpectedBusy(true);
    setExpectedError(null);
    try {
      const result = await Promise.resolve(
        updateCommercialEventExpectedLiability(order.developmentId, liveEvent.id, intent)
      );
      if (!result?.ok) {
        setExpectedError(result?.errors?.[0] || 'Unable to update expected liability');
        return;
      }
      setExpectedTick((value) => value + 1);
      onSaved?.(result.event);
    } finally {
      setExpectedBusy(false);
    }
  }

  function handleCreateContraCharge() {
    setErrors([]);
    setCreateContraStep('picker');
  }

  async function handleConfirmCreateContraCharge() {
    if (!liveEvent || !order?.developmentId) return;

    if (!selectedRecoveryPackageId) {
      setErrors(['Select a responsible subcontract package']);
      return;
    }

    const result = await Promise.resolve(
      createLinkedRecoveryFromOrigin(order.developmentId, liveEvent.id, {
        recoveryPackageId: selectedRecoveryPackageId,
        comment: createContraComment,
      })
    );

    if (!result.ok) {
      setErrors(result.errors || ['Unable to create linked contra charge']);
      return;
    }

    onSaved?.(result.origin);
    onLinkedRecoveryCreated?.(result.recovery, result.origin);
    setCreateContraStep(null);
    onClose?.();
  }

  async function handleDismissPotentialContra() {
    if (!liveEvent || !order?.developmentId) return;

    const result = await Promise.resolve(
      markPotentialContraChargeNotRequired(order.developmentId, liveEvent.id, {
        comment: dismissComment,
      })
    );

    if (!result.ok) {
      setErrors(result.errors || ['Unable to dismiss potential contra charge']);
      return;
    }

    onSaved?.(result.event);
    setDismissStep(false);
    onClose?.();
  }

  const drawerTitle = isCreate
    ? 'New Commercial Event'
    : `${liveEvent?.eventNumber || event?.eventNumber || 'Commercial Event'}`;

  const selectedPackage = recoveryPackageOptions.find(
    (option) => option.orderKey === selectedRecoveryPackageId
  );

  return (
    <PODrawerShell
      open={open}
      onClose={onClose}
      wide
      ariaLabel={drawerTitle}
    >
      <header className="po-ce-drawer__header po-ce-drawer__header--fixed">
          <div>
            <p className="po-ce-drawer__eyebrow">Commercial Events</p>
            <h2 className="po-ce-drawer__title">{drawerTitle}</h2>
            {liveEvent ? (
              <div className="po-ce-drawer__status">
                <StatusBadge statusKey={getRecoveryCommercialStatusForPresentation(liveEvent, liveEvent.orderKey)} />
                {isRecoveryEvent ? (
                  <RecoveryStatusBadge recoveryStatusKey={recoveryPresentation?.presentationRecoveryStatus || liveEvent.recoveryStatus} />
                ) : null}
              </div>
            ) : null}
          </div>
          <button type="button" className="po-drawer-close" onClick={onClose}>
            Close
          </button>
      </header>

      <div className="po-drawer-body po-ce-drawer" data-testid="commercial-event-drawer-body">

        {liveEvent &&
        !createContraStep &&
        !dismissStep &&
        (onOpenPackage || (hasLinkedRecovery(liveEvent) && onNavigateToLinkedEvent)) ? (
          <nav className="po-ce-drawer__nav" aria-label="Commercial event navigation">
            {onOpenPackage ? (
              <button
                type="button"
                className="po-ce-drawer__nav-action"
                onClick={() => onOpenPackage()}
              >
                {openPackageLabel}
              </button>
            ) : null}
            {hasLinkedRecovery(liveEvent) && onNavigateToLinkedEvent ? (
              <button
                type="button"
                className="po-ce-drawer__nav-action po-ce-drawer__nav-action--primary"
                onClick={() => onNavigateToLinkedEvent(liveEvent)}
              >
                {getLinkedEventNavigationLabel(liveEvent)}
              </button>
            ) : null}
          </nav>
        ) : null}

        {errors.length ? (
          <ul className="po-ce-drawer__errors">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}

        {showPotentialContraBanner && !createContraStep && !dismissStep ? (
          <section className="po-ce-drawer__potential-banner" role="status">
            <div>
              <strong>Recovery not yet raised against another subcontractor</strong>
              <p className="po-ce-drawer__helper">
                This event remains payable on this package. Create a separate recovery
                on the responsible subcontractor&apos;s package.
              </p>
              {liveEvent?.potentialContraChargeNotes ? (
                <p>{liveEvent.potentialContraChargeNotes}</p>
              ) : null}
            </div>
            {canCreateRecovery || canDismissRecovery ? <div className="po-ce-drawer__actions">
              {canCreateRecovery ? (
              <button
                type="button"
                className="po-btn-primary"
                onClick={handleCreateContraCharge}
              >
                Create Recovery on Responsible Package
              </button>
              ) : null}
              {canDismissRecovery ? (
              <button
                type="button"
                className="po-list-btn-secondary"
                onClick={() => setDismissStep(true)}
              >
                Mark Not Required
              </button>
              ) : null}
            </div> : null}
          </section>
        ) : null}

        {showRecoverySummary && !createContraStep && !dismissStep ? (
          <section className="po-ce-drawer__potential-banner" role="status">
            <div>
              <strong>{recoveryComplete ? 'Recovery complete' : 'Outstanding recovery'}</strong>
              {!recoveryComplete ? (
                <p className="po-ce-drawer__helper">
                  Use certificates to recover the balance. If the business will not pursue it,
                  Mark Not Required records an auditable reason.
                </p>
              ) : null}
              {recoveryPresentation && !recoveryPresentation.unavailable ? (
                <dl className="po-ce-drawer__linked-facts">
                  <div><dt>Recovery value</dt><dd>£{formatMoney(recoveryPresentation.recoveryMagnitude)}</dd></div>
                  <div><dt>Recovered to date</dt><dd>£{formatMoney(recoveryPresentation.recoveredToDate)}</dd></div>
                  <div><dt>Outstanding</dt><dd>£{formatMoney(recoveryPresentation.remainingRecovery)}</dd></div>
                </dl>
              ) : null}
            </div>
            {!recoveryComplete && canDismissRecovery ? (
              <button type="button" className="po-list-btn-secondary" onClick={() => setDismissStep(true)}>
                Mark Not Required
              </button>
            ) : null}
          </section>
        ) : null}

        {dismissStep ? (
          <section className="po-ce-drawer__workflow">
            <h3>Mark recovery not required</h3>
            <p className="po-ce-drawer__helper">
              Confirm that this cost will not be recovered from another subcontractor.
            </p>
            <label className="po-ce-drawer__field po-ce-drawer__field--wide">
              <span>{isRecoveryEvent ? 'Reason (required)' : 'Comment (optional)'}</span>
              <textarea
                rows={2}
                value={dismissComment}
                onChange={(e) => setDismissComment(e.target.value)}
              />
            </label>
            <div className="po-ce-drawer__actions">
              <button
                type="button"
                className="po-list-btn-secondary"
                onClick={() => setDismissStep(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="po-btn-primary"
                onClick={handleDismissPotentialContra}
              >
                Confirm not required
              </button>
            </div>
          </section>
        ) : null}

        {createContraStep === 'picker' ? (
          <section className="po-ce-drawer__workflow">
            <h3>Create recovery on responsible package</h3>
            <p className="po-ce-drawer__helper">
              Select the subcontractor package that should bear this recovery. A draft
              recovery event will be created on that package and can be edited before
              submission. It does not change that package&apos;s Current Contract Value.
            </p>

            {loadingPackages ? (
              <p className="po-ce-drawer__helper">Loading development packages…</p>
            ) : recoveryPackageOptions.length === 0 ? (
              <p className="po-ce-drawer__helper">
                No other subcontract packages are available in this development.
              </p>
            ) : (
              <div className="po-ce-drawer__package-picker">
                {recoveryPackageOptions.map((option) => (
                  <label
                    key={option.orderKey}
                    className={`po-ce-drawer__package-option${
                      selectedRecoveryPackageId === option.orderKey
                        ? ' po-ce-drawer__package-option--selected'
                        : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="recoveryPackage"
                      value={option.orderKey}
                      checked={selectedRecoveryPackageId === option.orderKey}
                      onChange={() => setSelectedRecoveryPackageId(option.orderKey)}
                    />
                    <span className="po-ce-drawer__package-option-body">
                      <strong>{formatRecoveryPackageOptionLabel(option)}</strong>
                      <span>
                        Current package value £{formatMoney(option.currentPackageValue)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}

            {selectedPackage ? (
              <p className="po-ce-drawer__helper">
                Draft recovery value will start at £
                {formatMoney(Math.abs(Number(liveEvent?.value) || 0))} based on the
                approved payable event on this package.
              </p>
            ) : null}

            <label className="po-ce-drawer__field po-ce-drawer__field--wide">
              <span>Comment (optional)</span>
              <textarea
                rows={2}
                value={createContraComment}
                onChange={(e) => setCreateContraComment(e.target.value)}
              />
            </label>

            <div className="po-ce-drawer__actions">
              <button
                type="button"
                className="po-list-btn-secondary"
                onClick={() => setCreateContraStep(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="po-btn-primary"
                disabled={!selectedRecoveryPackageId || loadingPackages}
                onClick={handleConfirmCreateContraCharge}
              >
                Create draft recovery
              </button>
            </div>
          </section>
        ) : null}

        {liveEvent && hasLinkedRecovery(liveEvent) && !createContraStep && !dismissStep ? (
          <DrawerSection
            title={
              isRecoveryEvent ? 'Related Payable Event' : 'Related Recovery Event'
            }
            tone="relationship"
          >
            <RelatedEventPanel
              developmentId={order?.developmentId}
              event={liveEvent}
              actionLabel={getLinkedEventNavigationLabel(liveEvent)}
              onOpenLinked={null}
            />
          </DrawerSection>
        ) : null}

        {/* PO-001 Slice 7B: a Draft recovery can be corrected too (its cost code is required before submission). */}
        {liveEvent && !editable && (!isRecoveryEvent || liveEvent.status === COMMERCIAL_EVENT_STATUSES.draft.key) ? (
          <section className="po-ce-drawer__readonly-banner">
            {lockedEventMessage(liveEvent)}
            {liveEvent.status === COMMERCIAL_EVENT_STATUSES.draft.key && onEdit && canEditCommercialEvent ? (
              <button type="button" className="po-list-btn-secondary" onClick={onEdit}>
                Edit draft
              </button>
            ) : null}
          </section>
        ) : null}

        {!createContraStep && !dismissStep && (editable || isCreate) ? (
          <form className="po-ce-drawer__form" onSubmit={handleSaveDraft}>
            <DrawerSection title="Commercial details">
              <div className="po-ce-drawer__grid">
                <label className="po-ce-drawer__field">
                  <span>Event type</span>
                  <select
                    value={form.eventType}
                    disabled={!editable || isRecoveryEvent || isSiteCreator}
                    onChange={(e) => updateField('eventType', e.target.value)}
                  >
                    {listCommercialEventTypeOptions().map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="po-ce-drawer__field">
                  <span>Category</span>
                  <select
                    value={form.category}
                    disabled={!editable}
                    onChange={(e) => updateField('category', e.target.value)}
                    required
                  >
                    {listCommercialEventCategoryOptions().map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="po-ce-drawer__field">
                  <span>Subcategory</span>
                  <select
                    value={form.subcategory}
                    disabled={!editable}
                    onChange={(e) => updateField('subcategory', e.target.value)}
                  >
                    {subcategoryOptions.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="po-ce-drawer__field">
                  <span>Responsibility</span>
                  <select
                    value={form.responsibility}
                    disabled={!editable}
                    onChange={(e) => updateField('responsibility', e.target.value)}
                    required
                  >
                    {listCommercialEventResponsibilityOptions().map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="po-ce-drawer__field po-ce-drawer__field--wide">
                  <span>Description</span>
                  <textarea
                    rows={3}
                    value={form.description}
                    disabled={!editable}
                    onChange={(e) => updateField('description', e.target.value)}
                    required
                  />
                </label>
              </div>
            </DrawerSection>

            {!isSiteCreator ? <DrawerSection title="Financial details">
              <div className="po-ce-drawer__grid">
                {isContraChargeForm && editable && !isRecoveryEvent ? (
                  <fieldset className="po-ce-drawer__field po-ce-drawer__field--wide">
                    <legend>Contra Charge Treatment</legend>
                    <p className="po-ce-drawer__helper">
                      Use Direct Recovery when money is owed by this subcontractor but
                      there is no payable origin event on another package. Use Contract
                      Amendment when this subcontract&apos;s contractual value should change.
                    </p>
                    <div className="po-ce-drawer__treatment-options">
                      {listCommercialEventFinancialTreatmentOptions().map((option) => (
                        <label
                          key={option.key}
                          className={`po-ce-drawer__treatment-option${
                            form.financialTreatment === option.key
                              ? ' po-ce-drawer__treatment-option--selected'
                              : ''
                          }`}
                        >
                          <input
                            type="radio"
                            name="financialTreatment"
                            value={option.key}
                            checked={form.financialTreatment === option.key}
                            onChange={() => updateField('financialTreatment', option.key)}
                          />
                          <span className="po-ce-drawer__treatment-option-body">
                            <strong>{option.label}</strong>
                            <span>{option.description}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}

                <label className="po-ce-drawer__field">
                  <span>
                    {isRecoverableDeductionForm
                      ? 'Contra / Recovery Value (£)'
                      : 'Value (£)'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={isRecoverableDeductionForm ? '0' : undefined}
                    value={form.value}
                    disabled={!editable}
                    onChange={(e) => updateField('value', e.target.value)}
                    placeholder={
                      isRecoverableDeductionForm
                        ? 'Enter recovery amount, e.g. 2500'
                        : isRecoveryEvent
                          ? 'Must remain negative'
                          : 'Positive = increase, negative = reduction'
                    }
                    required
                  />
                </label>

                {requiresRecoveryCodeSelection ? (
                  <label className="po-ce-drawer__field po-ce-drawer__field--wide">
                    <span>{isRecoveryCodeForm ? 'Recovery cost code (this subcontract account)' : 'Cost code (company cost codes)'}</span>
                    <select
                      value={form.recoveryCostCode}
                      disabled={!editable}
                      onChange={(e) => updateField('recoveryCostCode', e.target.value)}
                      aria-describedby="ce-recovery-code-help"
                    >
                      <option value="">{isRecoveryCodeForm ? 'Select the cost code this recovery belongs to…' : 'Select the cost code this event belongs to…'}</option>
                      {selectableCodes.filter((code) => code.active || code.code === form.recoveryCostCode).map((code) => (
                        <option key={code.costCodeId} value={code.code}>{code.label || code.code}</option>
                      ))}
                    </select>
                    <small id="ce-recovery-code-help">
                      {form.recoveryCostCode
                        ? (isRecoveryCodeForm
                          ? 'The recovery is attributed to this code in the certificate recovery schedule and the CVR.'
                          : 'The event is attributed to this development cost code.')
                        : 'This account spans several cost codes. No code is assumed: the Draft can be saved, but it cannot be submitted for approval until its cost code is selected.'}
                    </small>
                  </label>
                ) : null}
                {accountCodes.error ? <p className="po-ce-drawer__hint" role="alert">{accountCodes.error}</p> : null}

                <label className="po-ce-drawer__field">
                  <span>VAT treatment</span>
                  <select
                    value={form.vatTreatment}
                    disabled={!editable}
                    onChange={(e) => updateField('vatTreatment', e.target.value)}
                  >
                    {listCommercialEventVatTreatmentOptions().map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="po-ce-drawer__field">
                  <span>Date raised</span>
                  <input
                    type="date"
                    value={form.dateRaised}
                    disabled={!editable}
                    onChange={(e) => updateField('dateRaised', e.target.value)}
                  />
                </label>

                {canShowRecoverFromOtherOption ? (
                  <>
                    <div className="po-ce-drawer__field po-ce-drawer__field--wide">
                      <span>Recovery from another subcontractor</span>
                      <label className="po-ce-drawer__checkbox">
                        <input
                          type="checkbox"
                          checked={Boolean(form.potentialContraCharge)}
                          onChange={(e) =>
                            updateField('potentialContraCharge', e.target.checked)
                          }
                        />
                        <span>
                          Recover this cost from another subcontractor. This event
                          remains payable on this package; a separate recovery can be
                          raised against the responsible subcontractor after approval.
                        </span>
                      </label>
                    </div>

                    {form.potentialContraCharge ? (
                      <label className="po-ce-drawer__field po-ce-drawer__field--wide">
                        <span>Recovery notes (optional)</span>
                        <textarea
                          rows={2}
                          value={form.potentialContraChargeNotes}
                          onChange={(e) =>
                            updateField('potentialContraChargeNotes', e.target.value)
                          }
                          placeholder="Optional notes, e.g. responsible subcontractor or scope"
                        />
                      </label>
                    ) : null}
                  </>
                ) : null}

                {!canShowRecoverFromOtherOption && liveEvent?.potentialContraCharge ? (
                  <div className="po-ce-drawer__field po-ce-drawer__field--wide">
                    <span>Recovery notes</span>
                    <p className="po-ce-drawer__helper">
                      {liveEvent.potentialContraChargeNotes || '—'}
                    </p>
                  </div>
                ) : null}
              </div>
            </DrawerSection> : null}

            {editable ? (
              <div className="po-ce-drawer__actions">
                <button type="button" className="po-list-btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="po-btn-primary">
                  {isCreate ? 'Save draft' : 'Update draft'}
                </button>
              </div>
            ) : null}
          </form>
        ) : null}

        {liveEvent && !isCreate && !editable && !createContraStep && !dismissStep ? (
          <>
            <DrawerSection title="Commercial details">
              <dl className="po-ce-drawer__facts-grid">
                <div>
                  <dt>Event type</dt>
                  <dd>{getCommercialEventTypeMeta(liveEvent.eventType).label}</dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>
                    {getCommercialEventCategoryMeta(liveEvent.category).label}
                    {liveEvent.subcategory
                      ? ` — ${getCommercialEventSubcategoryMeta(liveEvent.category, liveEvent.subcategory).label}`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt>Responsibility</dt>
                  <dd>
                    {getCommercialEventResponsibilityMeta(liveEvent.responsibility).label}
                  </dd>
                </div>
                <div className="po-ce-drawer__facts-grid--wide">
                  <dt>Description</dt>
                  <dd>{liveEvent.description}</dd>
                </div>
              </dl>
            </DrawerSection>

            <DrawerSection title="Financial details">
              <dl className="po-ce-drawer__facts-grid">
                {drawerEvent.eventType === COMMERCIAL_EVENT_TYPES.contraCharge.key &&
                drawerEvent.financialTreatment ? (
                  <div>
                    <dt>Financial treatment</dt>
                    <dd>
                      {
                        listCommercialEventFinancialTreatmentOptions().find(
                          (option) => option.key === drawerEvent.financialTreatment
                        )?.label
                      }
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>
                    {isRecoverableDeductionFinancialTreatment(drawerEvent)
                      ? 'Contra / Recovery Value'
                      : 'Value'}
                  </dt>
                  <dd className={Number(drawerEvent.value) < 0 ? 'po-ce-value--negative' : ''}>
                    {isRecoverableDeductionFinancialTreatment(drawerEvent)
                      ? `£${formatMoney(formatRecoverableDeductionDisplayValue(drawerEvent.value))}`
                      : `£${formatMoney(drawerEvent.value)}`}
                  </dd>
                </div>
                <div>
                  <dt>Date raised</dt>
                  <dd>{formatPoDate(liveEvent.dateRaised)}</dd>
                </div>
                <div>
                  <dt>Raised by</dt>
                  <dd>{liveEvent.raisedBy || '—'}</dd>
                </div>
                {accountCodes.multiCode ? (
                  <div className="po-ce-drawer__facts-grid--wide">
                    <dt>{isRecoveryEvent || isRecoverableDeductionFinancialTreatment(drawerEvent) ? 'Recovery cost code' : 'Cost code'}</dt>
                    <dd>
                      {recoveryCodeConfirmed
                        ? ([...accountCodes.codes, ...(accountCodes.variationCodes || []), ...(accountCodes.developmentCodes || [])].find((code) => code.code === drawerEvent.costCode)?.label || drawerEvent.costCode)
                        : (
                          <span role="note">
                            {isCommercialEventEditable(drawerEvent.status)
                              ? 'Not confirmed. Edit this draft to select the cost code; it cannot be submitted for approval until then.'
                              : 'Not confirmed. No cost code was selected before submission, so this event cannot be certified on this multi-code account.'}
                          </span>
                        )}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </DrawerSection>
          </>
        ) : null}

        {liveEvent && !isCreate && !createContraStep && !dismissStep ? (
          <>
            {liveEvent.status === COMMERCIAL_EVENT_STATUSES.submitted.key ? (
              <section className="po-ce-drawer__section po-ce-drawer__section--workflow po-ce-drawer__workflow-decision" aria-labelledby="commercial-event-decision-heading">
                <div className="po-ce-drawer__section-heading po-ce-drawer__section-heading--static">
                  <h3 id="commercial-event-decision-heading">Submitted decision</h3>
                </div>
                <div className="po-ce-drawer__section-body">
                  {canDecideCommercialEvent ? (
                    <>
                      <p className="po-ce-drawer__helper">Approve this Commercial Event as uninstructed commercial authority, or reject it for correction. Approval adds its value to Current Contract but does not issue a Variation Order.</p>
                      <label className="po-ce-drawer__field po-ce-drawer__field--wide">
                        <span>Decision comment (optional)</span>
                        <textarea rows={2} value={workflowComment} onChange={(e) => setWorkflowComment(e.target.value)} />
                      </label>
                      <div className="po-ce-drawer__actions">
                        <button type="button" className="po-btn-primary" onClick={() => runWorkflow('approve')}>Approve Commercial Event</button>
                        <button type="button" className="po-list-btn-secondary" onClick={() => runWorkflow('reject')}>Reject</button>
                      </div>
                    </>
                  ) : (
                    <p className="po-ce-drawer__helper">This Commercial Event is awaiting a user with Commercial Event approval authority.</p>
                  )}
                </div>
              </section>
            ) : !isCreate &&
            ((canSubmitEvent && canSubmitCommercialEvent(liveEvent.status)) ||
              (canCloseEvent && canCloseCommercialEvent(liveEvent.status) && !isRecoveryEvent)) ? (
              <DrawerSection title="Workflow" tone="workflow">
                <label className="po-ce-drawer__field po-ce-drawer__field--wide">
                  <span>Comment (optional)</span>
                  <textarea
                    rows={2}
                    value={workflowComment}
                    onChange={(e) => setWorkflowComment(e.target.value)}
                  />
                </label>
                {canSubmitEvent && canSubmitCommercialEvent(liveEvent.status) && submissionNeedsCode ? (
                  <p id="ce-submit-needs-code" className="po-ce-drawer__hint" role="note">
                    Select this event's cost code before submitting: edit the Draft and choose it. This account spans several cost codes and none is assumed.
                  </p>
                ) : null}
                <div className="po-ce-drawer__actions">
                  {canSubmitEvent && canSubmitCommercialEvent(liveEvent.status) ? (
                    <button
                      type="button"
                      className="po-btn-primary"
                      onClick={() => runWorkflow('submit')}
                      disabled={submissionNeedsCode}
                      aria-describedby={submissionNeedsCode ? 'ce-submit-needs-code' : undefined}
                    >
                      Submit
                    </button>
                  ) : null}
                  {canCloseEvent && canCloseCommercialEvent(liveEvent.status) && !isRecoveryEvent ? (
                    <button
                      type="button"
                      className="po-list-btn-secondary"
                      onClick={() => runWorkflow('close')}
                    >
                      Close
                    </button>
                  ) : null}
                </div>
              </DrawerSection>
            ) : null}

            {canEditExpectedLiability ? <CommercialEventExpectedLiabilityPanel
              event={liveEvent}
              busy={expectedBusy}
              error={expectedError}
              onApply={handleExpectedLiabilityApply}
            /> : null}

            {canCreateVariationAccount && liveEvent.status==='submitted' && !isRecoveryEvent && liveEvent.eventType!==COMMERCIAL_EVENT_TYPES.budgetTransfer.key ? (
              <DrawerSection title="Variation Account forecast" tone="workflow">
                {variationAccountItem ? (
                  <div className="po-ce-drawer__linked-summary" role="status">
                    <p><strong>{variationAccountItem.reference}</strong> — QS Forecast £{formatMoney(variationAccountItem.qsForecast)}</p>
                    <p className="po-ce-drawer__helper">This Commercial Event is retained as the underlying change identity.</p>
                    {onOpenPackage ? <button type="button" className="po-btn-primary" onClick={handleOpenVariationAccount}>Open Variation Account</button> : null}
                  </div>
                ) : variationAccountOpen ? (
                  <div className="po-ce-drawer__grid">
                    <div className="po-ce-drawer__field po-ce-drawer__field--wide">
                      <span>Commercial Event</span>
                      <strong>{liveEvent.eventNumber} — {liveEvent.description}</strong>
                    </div>
                    <div className="po-ce-drawer__field"><span>Expected Liability</span><strong>£{formatMoney(liveEvent.effectiveExpectedLiability ?? liveEvent.expectedLiability ?? 0)}</strong></div>
                    <div className="po-ce-drawer__field"><span>Submitted value</span><strong>£{formatMoney(liveEvent.value)}</strong></div>
                    <label className="po-ce-drawer__field"><span>QS Forecast</span><input type="number" step="0.01" value={variationAccountForecast} onChange={e=>setVariationAccountForecast(e.target.value)} /></label>
                    <label className="po-ce-drawer__field po-ce-drawer__field--wide"><span>Reason</span><textarea rows={2} value={variationAccountReason} onChange={e=>setVariationAccountReason(e.target.value)} /></label>
                    {variationAccountError ? <p className="po-list-feedback po-list-feedback--error" role="alert">{variationAccountError}</p> : null}
                    <div className="po-ce-drawer__actions">
                      <button type="button" className="po-list-btn-secondary" onClick={()=>setVariationAccountOpen(false)}>Cancel</button>
                      <button type="button" className="po-btn-primary" disabled={variationAccountBusy||!variationAccountReason.trim()||variationAccountForecast===''} onClick={handleCreateVariationAccountForecast}>{variationAccountBusy?'Creating…':'Create VA forecast'}</button>
                    </div>
                  </div>
                ) : (
                  <div><p className="po-ce-drawer__helper">Establish a QS forecast for this same underlying change without creating another Commercial Event or contractual authority.</p><button type="button" className="po-btn-primary" onClick={()=>setVariationAccountOpen(true)}>Forecast in Variation Account</button></div>
                )}
              </DrawerSection>
            ) : null}

            {variationOrder || (canCreateVariationOrderAuthority && canCreateVariationOrder(liveEvent)) ? (
              <DrawerSection title="Variation Order" tone="workflow">
                {variationOrder ? (
                  <div className="po-ce-drawer__linked-summary">
                    <p><strong>{formatVariationOrderReference(variationOrder)}</strong> — {variationOrderStatusLabel(variationOrder.status)}</p>
                    <p className="po-ce-drawer__helper">
                      {variationOrder.status === 'issued'
                        ? `Formally instructed through this Variation Order against Purchase Order ${variationOrder.sourcePoNumber}. Its signed VO value now supersedes this CE as contractual authority.`
                        : `Formal instruction against Purchase Order ${variationOrder.sourcePoNumber}. This CE remains the monetary authority until Issue.`}
                    </p>
                    <button type="button" className="po-btn-primary" onClick={() => setVariationOrderOpen(true)}>Open Variation Order</button>
                  </div>
                ) : canCreateVariationOrderAuthority ? (
                  <div>
                    <p className="po-ce-drawer__helper">Create a formal order amendment from this approved Commercial Event. The CE fact and Current Contract calculation are not changed.</p>
                    <button type="button" disabled={variationOrderBusy} className="po-btn-primary" onClick={handleCreateVariationOrder}>{variationOrderBusy ? 'Creating…' : 'Create Variation Order'}</button>
                  </div>
                ) : null}
              </DrawerSection>
            ) : null}

            {liveEvent.auditHistory?.length ? (
              <DrawerSection title="Audit trail" defaultOpen={false} tone="audit">
                <ol className="po-ce-drawer__audit-list">
                  {liveEvent.auditHistory.map((entry) => (
                    <li key={entry.id}>
                      <strong>{getCommercialEventAuditActionLabel(entry.action)}</strong>
                      <span>{formatPoDateTime(entry.timestamp)}</span>
                      <span>{entry.actor}</span>
                      {entry.priorStatus || entry.newStatus ? (
                        <span>
                          {entry.priorStatus || '—'} → {entry.newStatus}
                        </span>
                      ) : null}
                      {entry.priorRecoveryStatus || entry.newRecoveryStatus ? (
                        <span>
                          {entry.priorRecoveryStatus || '—'} → {entry.newRecoveryStatus}
                        </span>
                      ) : null}
                      {entry.priorExpectedTreatment || entry.newExpectedTreatment ? (
                        <span>
                          {entry.priorExpectedTreatment || '—'} → {entry.newExpectedTreatment}
                          {entry.newEffectiveExpected != null
                            ? ` (£${formatMoney(entry.newEffectiveExpected)})`
                            : ''}
                        </span>
                      ) : null}
                      {entry.comment ? <p>{entry.comment}</p> : null}
                    </li>
                  ))}
                </ol>
              </DrawerSection>
            ) : null}
          </>
        ) : null}
      </div>
      <VariationOrderDrawer open={variationOrderOpen} variationOrder={variationOrder} onClose={() => setVariationOrderOpen(false)} onChanged={setVariationOrder} />
    </PODrawerShell>
  );
}
