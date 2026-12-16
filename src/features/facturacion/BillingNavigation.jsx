import React from 'react';
import { LayoutDashboard, BarChart3, Layers, FileText, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { BILLING_SECTIONS, billingSectionForTab, billingTabForSection } from './billingNavigation.js';

const icons = { overview: LayoutDashboard, evolution: BarChart3, commercial: Layers, invoices: FileText, audit: ShieldCheck };

export default function BillingNavigation({ tab, onChange }) {
    const { t } = useLanguage();
    const active = billingSectionForTab(tab);
    return (
        <nav className="billing-navigation" aria-label={t('Secciones de facturación')}>
            <div className="billing-navigation-main" role="group" aria-label={t('Secciones de facturación')}>
                {BILLING_SECTIONS.map(section => {
                    const Icon = icons[section.key];
                    const selected = active.key === section.key;
                    return (
                        <button key={section.key} type="button" className="billing-section-button"
                            aria-pressed={selected} onClick={() => onChange(billingTabForSection(section.key, tab))}>
                            <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                            <span className="billing-section-copy"><span>{t(section.label)}</span><small>{t(section.description)}</small></span>
                        </button>
                    );
                })}
            </div>
            {active.leaves.length > 1 && (
                <div className="billing-navigation-sub" role="group" aria-label={t(active.label)}>
                    {active.leaves.map(leaf => (
                        <button key={leaf.key} type="button" aria-pressed={tab === leaf.key} onClick={() => onChange(leaf.key)}>{t(leaf.label)}</button>
                    ))}
                </div>
            )}
        </nav>
    );
}
