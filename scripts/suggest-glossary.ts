/**
 * Builds src/data/translations/id/glossary.json: service names and technical terms that stay in English
 * in Indonesian translations. The Translation_Validator (scripts/lib/translation.ts) matches each term as a
 * whole word, case-sensitive, so plural forms that occur in the bank are separate entries.
 *
 * Sources:
 *  1. blueprint.json inScopeServices: full names, names without the parenthetical, the abbreviation in
 *     parentheses, and the name without its "Amazon"/"AWS" prefix when the bank uses that short form.
 *  2. CURATED_TERMS below (technical terms), kept only when they occur in the bank's explanation,
 *     optionExplanations or keyConcept.
 *  3. Plural forms (term + "s") that occur in the bank.
 *
 * Capitalized "Amazon ..." / "AWS ..." names and question tags found in the bank but absent from the
 * glossary are printed as candidates for manual review. They are never added automatically.
 *
 * Usage: npm run suggest:glossary
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const readJson = (p: string) => JSON.parse(readFileSync(resolve(root, p), 'utf8'))

interface BankQuestion {
  explanation: string
  optionExplanations: Record<string, string>
  keyConcept: string
  tags?: string[]
}

/** Technical terms learners use in English and the exam uses. Kept only if present in the bank. */
const CURATED_TERMS = [
  // Global infrastructure
  'Region', 'Availability Zone', 'AZ', 'Multi-AZ', 'edge location', 'Edge Location', 'Local Zone', 'Wavelength Zone',
  'AWS Cloud', 'AWS Region', 'Cross-Region', 'Multi-Region',
  // Identity and access
  'IAM user', 'IAM role', 'IAM policy', 'IAM group', 'IAM users', 'IAM roles', 'IAM policies', 'IAM groups',
  'IAM Access Analyzer', 'root user', 'MFA', 'SCP', 'Service Control Policy', 'access key', 'least privilege',
  // Networking
  'VPC', 'subnet', 'security group', 'network ACL', 'Network ACL', 'ACL', 'NACL', 'NAT', 'NAT gateway',
  'Internet Gateway', 'Elastic IP', 'VPC Flow Logs', 'Application Load Balancer', 'Network Load Balancer',
  'Elastic Load Balancing', 'ELB', 'ALB', 'DNS', 'CDN', 'VPN', 'IPsec',
  // Compute and pricing
  'Reserved Instance', 'Standard Reserved Instance', 'Convertible Reserved Instance', 'RI', 'Savings Plans',
  'Savings Plan', 'Compute Savings Plans', 'EC2 Instance Savings Plans', 'Spot Instance', 'On-Demand',
  'On-Demand Instance', 'Dedicated Host', 'Dedicated Instance', 'On-Demand Capacity Reservations', 'AMI',
  'Amazon Machine Image', 'EC2 Auto Scaling', 'Amazon EC2 Auto Scaling', 'Application Auto Scaling',
  'All Upfront', 'Partial Upfront', 'No Upfront', 'Free Tier', 'AWS Free Tier', 'Pricing Calculator',
  'AWS Pricing Calculator', 'Cost Explorer', 'Cost and Usage Report', 'Consolidated Billing',
  'TCO', 'Bring Your Own License', 'BYOL',
  // Storage and databases
  'S3 Standard', 'S3 Standard-IA', 'S3 One Zone-IA', 'S3 Intelligent-Tiering', 'S3 Glacier Instant Retrieval',
  'S3 Glacier Flexible Retrieval', 'S3 Glacier Deep Archive', 'S3 Transfer Acceleration', 'S3 Versioning',
  'S3 Lifecycle', 'S3 File Gateway', 'S3 Block Public Access', 'Block Public Access', 'Amazon Glacier',
  'EBS volume', 'EBS snapshot', 'Provisioned IOPS', 'DynamoDB Accelerator', 'DAX', 'Aurora Serverless',
  'RDS Multi-AZ', 'Redis OSS', 'Redis', 'Memcached', 'Valkey', 'MySQL', 'PostgreSQL', 'MariaDB', 'Oracle',
  'SQL Server', 'Microsoft SQL Server', 'SQL', 'NoSQL', 'OLTP', 'ACID', 'NFS', 'SMB', 'Windows File Server',
  'Amazon FSx for Windows File Server',
  // Security and compliance
  'DDoS', 'Shield Standard', 'Shield Advanced', 'AWS Shield Standard', 'AWS Shield Advanced', 'SOC', 'PCI DSS',
  'HIPAA', 'ISO', 'NIST', 'PII', 'PHI', 'SSE-S3', 'SSE-KMS', 'TLS', 'SSL', 'HTTP', 'HTTPS', 'SSH', 'FIDO',
  'AWS Artifact Agreements', 'Artifact Agreements', 'AWS Security Bulletins', 'AWS Acceptable Use Policy',
  'CIS AWS Foundations Benchmark', 'AWS Foundational Security Best Practices', 'Active Directory',
  'Microsoft Active Directory',
  // Support and programs
  'Basic Support', 'Developer Support', 'Business Support', 'Enterprise Support', 'Enterprise On-Ramp',
  'AWS Enterprise Support', 'AWS Business Support', 'AWS Developer Support', 'AWS Basic Support',
  'AWS Unified Operations', 'Unified Operations', 'Technical Account Manager', 'TAM',
  'Infrastructure Event Management', 'AWS Professional Services', 'Professional Services', 'AWS Partner Network',
  'APN', 'AWS Support API', 'AWS Health API', 'Price List API', 'AWS Support Center', 'AWS Trust and Safety',
  'AWS Abuse', 'AWS Skill Builder', 'AWS Knowledge Center', 'AWS Prescriptive Guidance', 'AWS Quick Start',
  'AWS Partner Solutions', 'AWS Solutions Library', 'APN Consulting Partners', 'APN Technology Partners',
  'Migration Acceleration Program', 'MAP', 'AWS Snowball', 'AWS Snowcone', 'AWS Snowmobile', 'AWS Snow Family',
  'AWS Elemental MediaConvert', 'AWS Resource Groups', 'AWS Billing', 'AWS Billing Conductor',
  'AWS CodeDeploy', 'AWS CodeCommit', 'AWS CodeArtifact', 'Amazon Personalize', 'Amazon Alexa',
  'Amazon Data Firehose', 'Amazon Q Business', 'Amazon Q Developer', 'Amazon Simple Storage Service',
  'Amazon Simple Email Service', 'Amazon QuickSight', 'AWS Cloud Adoption Framework', 'AWS CAF',
  'Domain Specialist Engineer', 'Cloud Support Engineer',
  // Services the bank mentions that are outside the blueprint scope list
  'AWS DataSync', 'DataSync', 'Amazon AppStream', 'AppStream', 'AWS Cost Management', 'AWS Organization', 'AWS STS',
  'Amazon MQ', 'Amazon Chime', 'AWS Chatbot', 'AWS CDK', 'AWS OpsWorks', 'AWS Lake Formation', 'Amazon SageMaker',
  'AWS Server Migration Service', 'Amazon Virtual Private Cloud', 'Amazon Elastic Compute Cloud',
  'AWS Command Line Interface', 'Amazon GameLift', 'Amazon SWF', 'AWS Managed Services', 'AWS Global Infrastructure',
  'AWS Customer Agreement', 'AWS Countdown', 'AWS SDK', 'AWS SDKs', 'AWS API', 'AWS APIs', 'Amazon Elastic Container Service',
  // Well-Architected and cloud concepts
  'AWS Well-Architected Framework', 'Well-Architected Framework', 'Well-Architected', 'Operational Excellence',
  'Performance Efficiency', 'Cost Optimization',
  'Shared Responsibility Model', 'shared responsibility model', 'IaaS', 'PaaS', 'SaaS',
  'Rehost', 'Replatform',
  // Tools, protocols and general acronyms used as-is
  'API', 'CLI', 'SDK', 'JSON', 'YAML', 'CSV', 'CPU', 'ETL', 'IP', 'IPv4', 'IPv6', 'SMTP', 'SMS', 'MQTT', 'USB',
  'Linux', 'Windows', 'Docker', 'Hadoop', 'Spark', 'Apache Spark', 'WordPress', 'VMware', 'VMware Cloud',
  'Git', 'Java', 'Python', 'Node.js', 'JavaScript', 'Ruby', 'DevOps', 'RAM',
]

/** Bare forms of blueprint services that are ordinary English words or too ambiguous to pin. */
const SHORT_FORM_STOPLIST = new Set([
  'Support', 'Q', 'Batch', 'Backup', 'Connect', 'Health', 'Translate', 'Compute', 'Console',
  'Management', 'Organizations', 'Catalog', 'Hub', 'Lex', 'Transit Gateway', 'Resource',
])

/** Words that are not terms even though they start with a capital letter. */
const NOT_TERMS = new Set(['AWS', 'Amazon', 'Correct', 'Incorrect', 'The', 'It', 'This', 'A', 'An'])

const questions: BankQuestion[] = [1, 2, 3, 4].flatMap((d) => readJson(`src/data/questions/d${d}.json`))
const blueprint = readJson('src/data/blueprint.json') as { inScopeServices: Record<string, string[]> }

const texts: string[] = []
for (const q of questions) {
  texts.push(q.explanation, q.keyConcept, ...Object.values(q.optionExplanations ?? {}))
}
const corpus = texts.join('\n')

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const occurs = (term: string) =>
  new RegExp(`(?<![A-Za-z0-9])${escapeRe(term)}(?![A-Za-z0-9])`).test(corpus)

const terms = new Set<string>()

// 1. Blueprint services
for (const names of Object.values(blueprint.inScopeServices)) {
  for (const raw of names) {
    const m = raw.match(/^(.*?)\s*\((.+)\)$/)
    const base = m ? m[1].trim() : raw
    terms.add(base)
    if (m) {
      terms.add(m[2].trim())
      terms.add(m[2].trim().replace(/^(Amazon|AWS)\s+/, ''))
    }
    const bare = base.replace(/^(Amazon|AWS)\s+/, '')
    if (bare !== base && !SHORT_FORM_STOPLIST.has(bare) && occurs(bare)) terms.add(bare)
  }
}
// Names the bank spells differently from the blueprint
for (const alt of ['Amazon QuickSight', 'AWS Migration Evaluator', 'AWS Health', 'AWS IAM', 'AWS DMS', 'AWS SCT']) {
  if (occurs(alt)) terms.add(alt)
}

// 2. Curated technical terms that occur in the bank
for (const t of CURATED_TERMS) if (occurs(t)) terms.add(t)

// 3. Plural forms that occur in the bank
for (const t of [...terms]) {
  if (/[a-z0-9]$/i.test(t) && occurs(`${t}s`)) terms.add(`${t}s`)
}
for (const t of [...terms]) {
  if (/s$/.test(t) && !/ss$/.test(t) && !occurs(t)) terms.delete(t)
}

const glossary = [...terms].filter((t) => t.trim() !== '').sort((a, b) => a.localeCompare(b, 'en'))
writeFileSync(resolve(root, 'src/data/translations/id/glossary.json'), JSON.stringify(glossary, null, 2) + '\n')
console.log(`Wrote ${glossary.length} terms to src/data/translations/id/glossary.json`)

// Review candidates: capitalized Amazon/AWS names and tags not covered by the glossary
const covered = (c: string) => glossary.some((g) => c === g || c.startsWith(`${g} `))
const counts = new Map<string, number>()
const re = /\b(?:Amazon|AWS)\s+[A-Z][A-Za-z0-9.-]*(?:\s+[A-Z][A-Za-z0-9.-]*)*/g
for (const m of corpus.matchAll(re)) {
  const c = m[0].replace(/\.$/, '')
  if (!NOT_TERMS.has(c) && !covered(c)) counts.set(c, (counts.get(c) ?? 0) + 1)
}
const candidates = [...counts].sort((a, b) => b[1] - a[1])
console.log(`\nUncovered Amazon/AWS candidates (${candidates.length}), review manually:`)
for (const [c, n] of candidates) console.log(`  ${n}\t${c}`)

const tagCounts = new Map<string, number>()
for (const q of questions) for (const t of q.tags ?? []) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)
const lower = new Set(glossary.map((g) => g.toLowerCase().replace(/[^a-z0-9]/g, '')))
const tagCandidates = [...tagCounts].filter(([t]) => !lower.has(t.replace(/[^a-z0-9]/g, ''))).map(([t]) => t)
console.log(`\nTags with no glossary match (${tagCandidates.length}): ${tagCandidates.sort().join(', ')}`)
