import React, { useEffect } from 'react';
import {
  AlertTriangle,
  BookOpen,
  FileText,
  Info,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';

export type LegalTab = 'about' | 'disclaimer' | 'privacy' | 'terms' | 'licenses';

interface LegalModalProps {
  open: boolean;
  activeTab: LegalTab;
  onTabChange: (tab: LegalTab) => void;
  onClose: () => void;
}

const TABS: Array<{ id: LegalTab; label: string; icon: React.ReactNode }> = [
  { id: 'about', label: 'About', icon: <Info className="w-3.5 h-3.5" /> },
  { id: 'disclaimer', label: 'Disclaimer', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  { id: 'privacy', label: 'Privacy Policy', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'terms', label: 'Terms of Use', icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'licenses', label: 'Licenses', icon: <Scale className="w-3.5 h-3.5" /> },
];

const OPEN_SOURCE_NOTICES = [
  { pkg: 'React & React DOM', license: 'MIT License', purpose: 'User interface rendering' },
  { pkg: 'Vite', license: 'MIT License', purpose: 'Frontend build toolchain' },
  { pkg: 'Tailwind CSS', license: 'MIT License', purpose: 'Styling framework' },
  { pkg: 'jsPDF', license: 'MIT License', purpose: 'Client-side A4/A3 PDF blueprint export' },
  { pkg: 'lucide-react', license: 'ISC License', purpose: 'Interface iconography' },
  { pkg: 'Express', license: 'MIT License', purpose: 'Server runtime support' },
  { pkg: 'dotenv', license: 'BSD-2-Clause', purpose: 'Environment configuration' },
  { pkg: '@google/genai', license: 'Apache-2.0', purpose: 'Platform SDK dependency' },
];

const LAST_UPDATED = 'December 2026';

export const LegalModal: React.FC<LegalModalProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="DraftLine CAD Legal & Information"
    >
      <div className="w-full max-w-[740px] max-h-[86vh] flex flex-col bg-[#1B2028] border border-[#3B4656] rounded-[4px] shadow-2xl overflow-hidden text-[#E2E8F0]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#141920] border-b border-[#2D3745] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[3px] bg-[#0EA5E9]/20 border border-[#38BDF8]/50 flex items-center justify-center text-[#38BDF8]">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[13.5px] font-bold text-white leading-tight">
                DraftLine CAD — Legal, Privacy &amp; Information
              </h2>
              <p className="text-[10.5px] text-[#94A3B8]">
                Last updated: {LAST_UPDATED} • Browser-based 2D Drafting Studio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal dialog"
            className="p-1.5 rounded-[3px] text-[#94A3B8] hover:text-white hover:bg-[#2A3340] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 px-3 py-2 bg-[#161B23] border-b border-[#2D3745] shrink-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#0EA5E9] text-white border border-[#38BDF8]'
                  : 'bg-[#1F2630] text-[#CBD5E1] border border-[#334155] hover:border-[#38BDF8]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-[12px] leading-relaxed text-[#CBD5E1] select-text">
          {activeTab === 'about' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[14px] font-semibold text-white">About DraftLine CAD</h3>
                <p>
                  <strong className="text-white">DraftLine CAD</strong> is an independent, browser-based
                  2D computer-aided drafting studio designed for architects, engineers, draftsmen, students,
                  and makers who need fast, accurate technical drawings without installing heavy desktop software.
                </p>
              </section>
              <section className="grid sm:grid-cols-2 gap-2.5">
                {[
                  ['Precision Drawing', 'Lines, polylines, arcs, circles, rectangles, polygons, splines, hatches, and blocks with sub-millimeter grid accuracy.'],
                  ['Smart Drafting Aids', 'Object snaps (Endpoint, Midpoint, Center, Quadrant, Intersection, Perpendicular), Ortho, Polar tracking, and Dynamic Input.'],
                  ['Dimensions & 360° Text', 'Aligned, linear, angular, and radial dimensions with instant mm/cm/m/in/ft switching and 1° step rotating text.'],
                  ['Open Exports', 'Export your drawings directly as vector DXF, SVG, high-resolution PNG, or bold high-contrast A4/A3 PDF blueprints.'],
                ].map(([title, desc]) => (
                  <div
                    key={title}
                    className="p-3 rounded-[3px] bg-[#141920] border border-[#2D3745]"
                  >
                    <div className="text-[11.5px] font-semibold text-[#38BDF8] mb-1">{title}</div>
                    <p className="text-[11px] text-[#94A3B8] leading-snug">{desc}</p>
                  </div>
                ))}
              </section>
              <section className="p-3 rounded-[3px] bg-[#141920] border border-[#2D3745] text-[11px] text-[#94A3B8]">
                <strong className="text-[#E2E8F0]">Independent Product Notice:</strong> DraftLine CAD is
                an original web application and is not affiliated with, sponsored by, or endorsed by any
                third-party CAD software vendor.
              </section>
            </>
          )}

          {activeTab === 'disclaimer' && (
            <>
              <section className="p-3.5 rounded-[3px] bg-[#451A03]/40 border border-[#F59E0B]/50 space-y-1.5">
                <h3 className="text-[13px] font-semibold text-[#FCD34D] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Important Engineering &amp; Construction Disclaimer</span>
                </h3>
                <p className="text-[11.5px] text-[#FDE68A]">
                  DraftLine CAD is provided strictly as a drafting and visualization aid &ldquo;as is&rdquo;
                  without any warranty of structural, mechanical, electrical, or regulatory compliance.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">1. Verify Before Building or Fabrication</h4>
                <p>
                  Always double-check scale factors, unit conversions (mm, cm, m, in, ft), printed PDF
                  dimensions, and tolerances with physical calibration tools. Structural plans, building
                  blueprints, and manufacturing schematics must be reviewed and stamped by a qualified,
                  licensed engineer or architect before construction, fabrication, or permit submission.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">2. No Professional Advice</h4>
                <p>
                  Nothing produced inside this application constitutes certified engineering, architectural,
                  surveying, or legal advice. The publisher assumes no liability for errors, rounding
                  differences, browser display scaling, or construction/material losses resulting from the
                  use of exported drawings.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">3. File Export Compatibility</h4>
                <p>
                  While DXF, SVG, PNG, and PDF exports follow open standard formats, minor visual differences
                  (fonts, line weights, hatch density, or arrow scaling) may occur when opened in external
                  viewers or printers. Always review output before final printing.
                </p>
              </section>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[14px] font-semibold text-white">Privacy Policy</h3>
                <p>
                  Your privacy matters. DraftLine CAD is engineered around <strong className="text-white">local-first storage</strong> so your drawings stay on your own device.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">1. Data Stored in Your Browser</h4>
                <ul className="list-disc pl-5 space-y-1 text-[#CBD5E1]">
                  <li>Account credentials created on this site are hashed locally using <strong>PBKDF2-SHA256</strong> and stored strictly inside your browser&apos;s storage.</li>
                  <li>Your drawings, saved folders, layers, and dimension style preferences are stored locally via <strong>localStorage / IndexedDB</strong>.</li>
                  <li>We do not sell, rent, or transmit your CAD drawings or personal information to third-party advertisers.</li>
                </ul>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">2. Cookies &amp; External Resources</h4>
                <p>
                  DraftLine CAD does not set advertising or cross-site tracking cookies. Only standard
                  typography stylesheets (Google Fonts: DM Sans and IBM Plex Mono) may be fetched by your
                  browser to render text cleanly.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">3. Your Control &amp; Data Deletion</h4>
                <p>
                  Because data is saved on your device, clearing your browser&apos;s site data will permanently
                  remove local accounts and drawings. Always keep exported backups (DXF, SVG, PNG, or PDF)
                  of important work.
                </p>
              </section>
            </>
          )}

          {activeTab === 'terms' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[14px] font-semibold text-white">Terms of Use</h3>
                <p>
                  By accessing or using DraftLine CAD, you agree to the following terms governing your use
                  of this website and its drafting tools.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">1. Ownership of Your Drawings</h4>
                <p>
                  You retain 100% ownership and copyright of all original drawings, floor plans, diagrams,
                  and designs you create and export using DraftLine CAD, including for commercial projects.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">2. Permitted Use &amp; Restrictions</h4>
                <p>
                  You may use DraftLine CAD for lawful personal, educational, and commercial drafting work.
                  You agree not to attempt to disrupt the website, inject malicious code, or misrepresent
                  this application as another company&apos;s software.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">3. Backups &amp; Availability</h4>
                <p>
                  This tool is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
                  Users are solely responsible for exporting and backing up important drawings regularly.
                  Features may be updated or improved at any time without prior notice.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">4. Limitation of Liability</h4>
                <p>
                  To the maximum extent permitted by applicable law, DraftLine CAD and its operator shall
                  not be liable for any direct, indirect, incidental, or consequential damages arising from
                  the use or inability to use the application or its exported files.
                </p>
              </section>
            </>
          )}

          {activeTab === 'licenses' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[14px] font-semibold text-white">Copyright &amp; Open-Source Licenses</h3>
                <p>
                  <strong className="text-white">© {new Date().getFullYear()} DraftLine CAD.</strong> All
                  original application code, UI layouts, favicon, templates, and documentation are created
                  independently. All third-party brand names belong to their respective owners and are not
                  claimed by DraftLine CAD.
                </p>
              </section>
              <section className="space-y-2">
                <h4 className="text-[12.5px] font-semibold text-white">Open-Source Software Notices</h4>
                <div className="border border-[#2D3745] rounded-[3px] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-[#141920] text-[#94A3B8]">
                      <tr>
                        <th className="px-3 py-2 border-b border-[#2D3745]">Library</th>
                        <th className="px-3 py-2 border-b border-[#2D3745]">License</th>
                        <th className="px-3 py-2 border-b border-[#2D3745]">Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      {OPEN_SOURCE_NOTICES.map((item) => (
                        <tr key={item.pkg} className="border-b border-[#232B36] last:border-b-0">
                          <td className="px-3 py-1.5 font-mono text-white">{item.pkg}</td>
                          <td className="px-3 py-1.5 text-[#7DD3FC]">{item.license}</td>
                          <td className="px-3 py-1.5 text-[#94A3B8]">{item.purpose}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10.5px] text-[#94A3B8]">
                  Build-time tooling includes packages under BSD-3-Clause, MPL-2.0 (lightningcss), and
                  CC-BY-4.0 (caniuse-lite). Typography uses open-licensed Google Fonts (DM Sans and IBM Plex Mono).
                  The standard DXF format header token <code className="font-mono text-[#CBD5E1]">$ACADVER</code> is
                  used solely for technical file interoperability.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#141920] border-t border-[#2D3745] text-[10.5px] text-[#94A3B8] shrink-0">
          <span>© {new Date().getFullYear()} DraftLine CAD — Independent 2D Drafting Studio</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11px] font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
