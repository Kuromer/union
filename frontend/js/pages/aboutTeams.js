import { authState } from "../auth.js";
import { icon } from "../icons.js";
import { esc } from "../ui.js";
import { bindPublicHeaderEvents, renderPublicHeader } from "./landing.js";

const TEAMS_DETAILED = [
  {
    code: "PR",
    arabicTitle: "العلاقات العامة (Public Relations)",
    tagline: "الشراكات، الرعايات، والتمثيل المؤسسي",
    description:
      "يمثل تيم العلاقات العامة الواجهة الرسمية للاتحاد أمام المؤسسات والشركات والجهات الأكاديمية، ويتولى بناء شبكة الشراكات وتأمين الرعايات اللازمة لدعم الأنشطة الطلابية.",
    responsibilities: [
      "إبرام اتفاقيات الرعاية والشراكة ومتابعة عقود التعاون.",
      "تنسيق دعوات المتحدثين والضيوف الرسميين في الندوات والمؤتمرات.",
      "إدارة المراسلات الرسمية والبروتوكول الخارجي للاتحاد.",
    ],
    skills: ["التفاوض", "بناء العلاقات المؤسسية", "إدارة الشراكات", "مهارات التواصل"],
  },
  {
    code: "HR",
    arabicTitle: "الموارد البشرية (Human Resources)",
    tagline: "تطوير الكوادر، الجودة، وتوثيق الأداء",
    description:
      "يختص تيم الـ HR بمتابعة كفاءة الأداء داخل كل تيم، رصد الحضور والغياب، كتابة واعتماد محاضر الاجتماعات، وحساب نظام التقييم الشهري وإعداد التقارير الدورية.",
    responsibilities: [
      "إدارة مقابلات الأعضاء الجدد وتوزيعهم على التيمات المناسبة.",
      "متابعة التزام التيمات وحضور الاجتماعات والفعاليات.",
      "كتابة ورفع محاضر الاجتماعات وإعداد تقارير الأداء الشهرية.",
    ],
    skills: ["تقييم الأداء", "كتابة المحاضر والتقارير", "إدارة المواهب", "حل المشكلات"],
  },
  {
    code: "Dev",
    arabicTitle: "التطوير التقني (Development & Tech)",
    tagline: "البنية البرمجية، المنصات، والحلول الرقمية",
    description:
      "يتولى تيم التطوير بناء وتشغيل الأنظمة الرقمية الخاصة بالاتحاد، أتمتة سير العمل الداخلي، وتنظيم الورش التقنية والمسابقات البرمجية للطلبة.",
    responsibilities: [
      "تصميم وتطوير المنصة الرقمية، قواعد البيانات، وواجهات البرمجة (APIs).",
      "تقديم الدعم التقني الكامل للفعاليات والمسابقات البرمجية.",
      "إقامة معسكرات تدريبية وورش عمل عملية في البرمجة والأنظمة.",
    ],
    skills: ["تطوير الويب والـ Backend", "قواعد البيانات", "Git والعمل الجماعي", "أمن المعلومات"],
  },
  {
    code: "Media",
    arabicTitle: "الإعلام والتصميم (Media & Creative)",
    tagline: "الهوية البصرية، الإنتاج، والمحتوى الرقمي",
    description:
      "يعمل تيم الإعلام على توثيق أنشطة الاتحاد وإبرازها بصورة بصرية متناسقة عبر التصميم الجرافيكي، التصوير والمونتاج، وصياغة الحملات الإعلامية.",
    responsibilities: [
      "تصميم الهوية البصرية والمطبوعات والمنشورات الخاصة بالفعاليات.",
      "التغطية الفوتوغرافية والفيديو والمونتاج لكافة أحداث الاتحاد.",
      "إدارة المحتوى التحريري وصياغة الرسائل الإعلامية.",
    ],
    skills: ["التصميم الجرافيكي", "التصوير والمونتاج", "صناعة المحتوى", "الهوية البصرية"],
  },
  {
    code: "OR",
    arabicTitle: "التنظيم واللوجستيات (Organization & Logistics)",
    tagline: "التشغيل الميداني، القاعات، وإدارة الفعاليات",
    description:
      "يشكل تيم التنظيم العمود التنفيذي للفعاليات على أرض الواقع عبر تخطيط التجهيزات اللوجستية، إدارة القاعات والمستلزمات، وتنظيم حركة الحضور.",
    responsibilities: [
      "تجهيز القاعات والمدرجات وحصر الاحتياجات والمشتريات اللوجستية.",
      "إدارة التسجيل والاستقبال وحركة الحضور خلال الفعاليات.",
      "إعداد جداول التشغيل الميداني ومتابعة تنفيذ المهام التحضيرية.",
    ],
    skills: ["إدارة الفعاليات", "التخطيط اللوجستي", "إدارة الوقت والأزمات", "العمل الميداني"],
  },
];

export async function renderAboutTeamsPage(container) {
  const isLoggedIn = Boolean(authState.user);
  let activeCode = "ALL";

  function render() {
    const visible = activeCode === "ALL" ? TEAMS_DETAILED : TEAMS_DETAILED.filter((t) => t.code === activeCode);

    container.innerHTML = `
      <div style="min-height:100vh;display:flex;flex-direction:column">
        ${renderPublicHeader("/about-teams")}

        <section class="hero-section" style="padding:36px 24px">
          <div style="max-width:1160px;margin:0 auto">
            <div class="row-between" style="flex-wrap:wrap;gap:14px">
              <div>
                <span class="badge badge-blue" style="margin-bottom:8px">دليل التيمات</span>
                <h1 style="margin:0 0 6px;font-size:28px;font-weight:700">تيمات اتحاد الطلاب (PR, HR, Dev, Media, OR)</h1>
                <p style="margin:0;color:var(--text-secondary);max-width:680px;font-size:14.5px">
                  استعراض مهام كل لجنة ودورها داخل منظومة العمل الطلابي والمهارات التي يكتسبها أعضاؤها.
                </p>
              </div>
              <div class="row" style="gap:8px">
                <a href="/" data-link="/" class="btn btn-secondary btn-sm">${icon("arrowRight", 14)} الرئيسية</a>
                ${!isLoggedIn ? `<a href="/login" data-link="/login" class="btn btn-primary btn-sm">${icon("lock", 14)} تسجيل الدخول</a>` : ""}
              </div>
            </div>

            <div style="margin-top:20px">
              <div class="tabs">
                <button type="button" class="tab ${activeCode === "ALL" ? "active" : ""}" data-code="ALL">الكل (5)</button>
                ${TEAMS_DETAILED.map((t) => `<button type="button" class="tab ${activeCode === t.code ? "active" : ""}" data-code="${esc(t.code)}">${esc(t.code)}</button>`).join("")}
              </div>
            </div>
          </div>
        </section>

        <section class="public-section">
          <div class="stack-md">
            ${visible
              .map(
                (t) => `
              <article class="card" style="padding:22px">
                <div class="row-between" style="flex-wrap:wrap;gap:10px;margin-bottom:10px">
                  <div class="row" style="gap:10px;flex-wrap:wrap">
                    <span class="badge badge-blue" style="font-size:13px;padding:4px 12px;font-weight:700">${esc(t.code)}</span>
                    <h2 style="margin:0;font-size:18px;font-weight:700">${esc(t.arabicTitle)}</h2>
                  </div>
                  <span style="font-size:12.5px;color:var(--text-muted)">${esc(t.tagline)}</span>
                </div>

                <p style="margin:0 0 16px;font-size:14px;color:var(--text-secondary)">${esc(t.description)}</p>

                <div class="grid-2">
                  <div style="padding:14px;border-radius:10px;background:var(--bg-subtle)">
                    <strong style="font-size:13px;color:var(--text-main)">المسؤوليات الرئيسية</strong>
                    <ul style="margin:8px 0 0;padding-right:18px;font-size:13px;color:var(--text-secondary)">
                      ${t.responsibilities.map((item) => `<li style="margin-bottom:4px">${esc(item)}</li>`).join("")}
                    </ul>
                  </div>

                  <div style="padding:14px;border-radius:10px;background:var(--bg-subtle)">
                    <strong style="font-size:13px;color:var(--text-main)">المهارات المكتسبة</strong>
                    <div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:10px">
                      ${t.skills
                        .map(
                          (sk) =>
                            `<span class="badge" style="background:var(--bg-surface);border:1px solid var(--border-strong);color:var(--text-secondary);padding:4px 10px">${esc(sk)}</span>`
                        )
                        .join("")}
                    </div>
                  </div>
                </div>
              </article>
            `
              )
              .join("")}
          </div>
        </section>
      </div>
    `;

    bindPublicHeaderEvents(container);
    container.querySelectorAll(".tab[data-code]").forEach((tab) => {
      tab.addEventListener("click", () => {
        activeCode = tab.dataset.code;
        render();
      });
    });
  }

  render();
}
