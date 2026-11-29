import { join } from "node:path";

import {
  Document,
  Font,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import { candidate, education } from "../profile";
import type { TailoredResume } from "../tailor";

/**
 * The tailored resume, drawn straight to PDF (no browser). Single column with
 * real, selectable text so applicant-tracking systems parse it cleanly; the
 * polish comes from type, spacing and a single accent colour.
 */

const fonts = join(process.cwd(), "assets/fonts");
Font.register({
  family: "Geist",
  fonts: [
    { src: join(fonts, "Geist-Regular.ttf"), fontWeight: 400 },
    { src: join(fonts, "Geist-Italic.ttf"), fontWeight: 400, fontStyle: "italic" },
    { src: join(fonts, "Geist-Medium.ttf"), fontWeight: 500 },
    { src: join(fonts, "Geist-SemiBold.ttf"), fontWeight: 600 },
    { src: join(fonts, "Geist-Bold.ttf"), fontWeight: 700 },
  ],
});
// Never split words across lines.
Font.registerHyphenationCallback((word) => [word]);

const c = {
  ink: "#15181d",
  body: "#2c3038",
  muted: "#626873",
  faint: "#a3a8b0",
  rule: "#e2e4e8",
  accent: "#b4152b",
};

const s = StyleSheet.create({
  page: {
    fontFamily: "Geist",
    fontSize: 8.8,
    lineHeight: 1.38,
    color: c.body,
    paddingTop: 34,
    paddingBottom: 28,
    paddingHorizontal: 42,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingBottom: 12,
    borderBottomWidth: 0.75,
    borderBottomColor: c.rule,
  },
  name: {
    fontSize: 24,
    fontWeight: 600,
    color: c.ink,
    letterSpacing: -0.6,
    lineHeight: 1.05,
  },
  headline: {
    marginTop: 6,
    fontSize: 10.5,
    fontWeight: 500,
    color: c.accent,
  },
  contacts: { alignItems: "flex-end", fontSize: 8, lineHeight: 1.45 },
  contact: { color: c.muted, textDecoration: "none" },

  section: { marginTop: 12 },
  sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  sectionTitle: {
    fontSize: 7.6,
    fontWeight: 600,
    letterSpacing: 1.6,
    color: c.accent,
    textTransform: "uppercase",
  },
  sectionRule: {
    flexGrow: 1,
    height: 0.75,
    marginLeft: 8,
    backgroundColor: c.rule,
  },

  summary: { fontSize: 9, lineHeight: 1.48 },

  skillRow: { flexDirection: "row", marginBottom: 2 },
  skillLabel: { width: 82, fontWeight: 600, color: c.ink, fontSize: 8.6 },
  skillValues: { flex: 1, fontSize: 8.6, color: c.muted },
  skillMatched: { fontWeight: 500, color: c.ink },

  role: { marginBottom: 8 },
  roleTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  roleTitle: { fontSize: 9.8, fontWeight: 600, color: c.ink },
  dates: { fontSize: 8.2, color: c.muted },
  company: { fontSize: 8.8, fontWeight: 500, color: c.body, marginTop: 1 },
  place: { fontWeight: 400, color: c.muted },
  bullets: { marginTop: 3.5 },
  bullet: { flexDirection: "row", marginBottom: 2 },
  dot: {
    width: 2.6,
    height: 2.6,
    borderRadius: 1.3,
    backgroundColor: c.faint,
    marginTop: 4.6,
    marginRight: 7,
    marginLeft: 1,
  },
  bulletText: { flex: 1, fontSize: 8.7 },

  eduTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  eduDegree: { fontSize: 9.2, fontWeight: 600, color: c.ink },
  muted: { color: c.muted },
  dotSep: { color: c.faint },
});

const strip = (url: string) =>
  url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={s.section}>
      <View style={s.sectionHead} wrap={false}>
        <Text style={s.sectionTitle}>{title}</Text>
        <View style={s.sectionRule} />
      </View>
      {children}
    </View>
  );
}

export function ResumeDocument({ resume }: { resume: TailoredResume }) {
  const matched = new Set(resume.matchedKeywords);
  /** Four short lines so the contact block is no taller than the name. */
  const contacts: [string, string | null][][] = [
    [
      [candidate.phone, `tel:${candidate.phone.replace(/\s/g, "")}`],
      [`${candidate.city}, UAE`, null],
    ],
    [[candidate.email, `mailto:${candidate.email}`]],
    [
      [strip(candidate.website), candidate.website],
      [strip(candidate.github), candidate.github],
    ],
    [[strip(candidate.linkedin), candidate.linkedin]],
  ];

  return (
    <Document
      title={`${candidate.name} — Resume`}
      author={candidate.name}
      subject={resume.headline}
      keywords={resume.matchedKeywords.slice(0, 12).join(", ")}
      creator={candidate.name}
      producer={candidate.name}
    >
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View>
            <Text style={s.name}>{candidate.name}</Text>
            <Text style={s.headline}>{resume.headline}</Text>
          </View>
          <View style={s.contacts}>
            {contacts.map((line) => (
              <Text key={line[0][0]} style={s.contact}>
                {line.map(([label, href], i) => (
                  <Text key={label}>
                    {i > 0 && <Text style={s.dotSep}>{"  ·  "}</Text>}
                    {href ? (
                      <Link src={href} style={s.contact}>
                        {label}
                      </Link>
                    ) : (
                      label
                    )}
                  </Text>
                ))}
              </Text>
            ))}
          </View>
        </View>

        <Section title="Profile">
          <Text style={s.summary}>{resume.summary}</Text>
        </Section>

        <Section title="Skills">
          {resume.skills.map((group) => (
            <View key={group.title} style={s.skillRow}>
              <Text style={s.skillLabel}>{group.title}</Text>
              <Text style={s.skillValues}>
                {group.skills.map((skill, i) => (
                  <Text key={skill}>
                    <Text style={matched.has(skill) ? s.skillMatched : {}}>
                      {skill}
                    </Text>
                    {i < group.skills.length - 1 ? ", " : ""}
                  </Text>
                ))}
              </Text>
            </View>
          ))}
          <View style={s.skillRow}>
            <Text style={s.skillLabel}>Languages</Text>
            <Text style={s.skillValues}>
              {Object.entries(candidate.languages)
                .map(([lang, level]) => `${lang} (${level})`)
                .join(", ")}
            </Text>
          </View>
        </Section>

        <Section title="Experience">
          {resume.roles.map((role) => (
            <View
              key={`${role.company}-${role.start}`}
              style={s.role}
              wrap={false}
            >
              <View style={s.roleTop}>
                <Text style={s.roleTitle}>{role.title}</Text>
                <Text style={s.dates}>
                  {role.start} – {role.end}
                </Text>
              </View>
              <Text style={s.company}>
                {role.company}
                <Text style={s.place}> · {role.place}</Text>
              </Text>
              <View style={s.bullets}>
                {role.bullets.map((bullet) => (
                  <View key={bullet} style={s.bullet}>
                    <View style={s.dot} />
                    <Text style={s.bulletText}>{bullet}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </Section>

        <Section title="Education">
          <View style={s.eduTop}>
            <Text style={s.eduDegree}>{education.degree}</Text>
            <Text style={s.dates}>
              {education.start} – {education.end}
            </Text>
          </View>
          <Text style={s.muted}>{education.school}</Text>
        </Section>

      </Page>
    </Document>
  );
}
