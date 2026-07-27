/**
 * ISO 9001:2015 — quality management system requirements, clauses 4-10.
 *
 * As with ISO 27001, clause numbers and titles are factual references; every
 * `intent` is GagaMuller's own wording. No standard text is reproduced.
 *
 * WHY THIS SITS ALONGSIDE ISO 27001 RATHER THAN SEPARATELY
 * Both standards use the Annex SL high-level structure, so clauses 4-10 line up
 * almost one to one. Context, leadership, planning, competence, documented
 * information, internal audit, management review, nonconformity and improvement
 * are the same management processes applied to a different object. Running them
 * as one set of obligations with two sets of control mappings is what makes a
 * combined audit cheaper than two separate ones - and is the single biggest
 * saving available here.
 *
 * `sharedWith27001` marks where a single piece of evidence satisfies both.
 */

const CLAUSES = {
  '4.1': { title: 'Understanding the organisation and its context', sharedWith27001: '4.1', intent: 'Internal and external issues relevant to quality objectives are identified and reviewed.' },
  '4.2': { title: 'Understanding the needs and expectations of interested parties', sharedWith27001: '4.2', intent: 'Customers, regulators and partners are identified with their quality requirements.' },
  '4.3': { title: 'Determining the scope of the quality management system', sharedWith27001: '4.3', intent: 'The QMS scope covers delivery of the hosted application estate and associated services.' },
  '4.4': { title: 'Quality management system and its processes', sharedWith27001: '4.4', intent: 'Processes, their sequence, criteria and measures are determined and managed.' },

  '5.1': { title: 'Leadership and commitment', sharedWith27001: '5.1', intent: 'Top management demonstrates commitment through the management review and resourcing decisions.' },
  '5.2': { title: 'Policy', sharedWith27001: '5.2', intent: 'A quality policy is established, approved and communicated.' },
  '5.3': { title: 'Organisational roles, responsibilities and authorities', sharedWith27001: '5.3', intent: 'Responsibilities and authorities are assigned, communicated and recorded.' },

  '6.1': { title: 'Actions to address risks and opportunities', sharedWith27001: '6.1', intent: 'Risks and opportunities affecting conformity of services are determined and addressed.' },
  '6.2': { title: 'Quality objectives and planning to achieve them', sharedWith27001: '6.2', intent: 'Measurable quality objectives are set, planned and monitored.' },
  '6.3': { title: 'Planning of changes', sharedWith27001: '6.3', intent: 'Changes to the QMS are planned and carried out systematically.' },

  '7.1': { title: 'Resources', sharedWith27001: '7.1', intent: 'People, infrastructure and environment needed for consistent delivery are provided.' },
  '7.2': { title: 'Competence', sharedWith27001: '7.2', intent: 'Competence is determined, achieved and evidenced by training records.' },
  '7.3': { title: 'Awareness', sharedWith27001: '7.3', intent: 'Personnel are aware of the quality policy, objectives and their contribution.' },
  '7.4': { title: 'Communication', sharedWith27001: '7.4', intent: 'Internal and external communications relevant to the QMS are determined.' },
  '7.5': { title: 'Documented information', sharedWith27001: '7.5', intent: 'Documented information is created, updated and controlled. This platform provides version control, immutability and retention.' },

  '8.1': { title: 'Operational planning and control', sharedWith27001: '8.1', intent: 'Processes needed to meet service requirements are planned and controlled.' },
  '8.2': { title: 'Requirements for products and services', intent: 'Customer requirements are determined, reviewed and communicated before commitment.' },
  '8.3': { title: 'Design and development of products and services', intent: 'Application design and development is planned, reviewed, verified and validated, with records retained through source control and review history.' },
  '8.4': { title: 'Control of externally provided processes, products and services', sharedWith27001: '5.19', intent: 'External providers are evaluated, selected and monitored against defined criteria.' },
  '8.5': { title: 'Production and service provision', intent: 'Service delivery is controlled, with identification, traceability and change control.' },
  '8.6': { title: 'Release of products and services', intent: 'Services are released only after planned verification, evidenced by pipeline gates and approvals.' },
  '8.7': { title: 'Control of nonconforming outputs', sharedWith27001: '10.2', intent: 'Nonconforming outputs are identified, controlled and corrected, with records retained.' },

  '9.1': { title: 'Monitoring, measurement, analysis and evaluation', sharedWith27001: '9.1', intent: 'Performance and customer satisfaction are monitored and analysed.' },
  '9.2': { title: 'Internal audit', sharedWith27001: '9.2', intent: 'Internal audits are conducted at planned intervals by independent auditors.' },
  '9.3': { title: 'Management review', sharedWith27001: '9.3', intent: 'Top management reviews the QMS at planned intervals, at least annually.' },

  '10.1': { title: 'Improvement — general', sharedWith27001: '10.1', intent: 'Opportunities for improvement are determined and acted on.' },
  '10.2': { title: 'Nonconformity and corrective action', sharedWith27001: '10.2', intent: 'Nonconformities are reacted to, root causes evaluated, and corrective action taken and reviewed.' },
  '10.3': { title: 'Continual improvement', sharedWith27001: '10.1', intent: 'The suitability, adequacy and effectiveness of the QMS is continually improved.' }
};

for (const [id, c] of Object.entries(CLAUSES)) c.id = id;

const shared = Object.values(CLAUSES).filter(c => c.sharedWith27001).length;

module.exports = {
  standard: 'ISO 9001:2015',
  CLAUSES,
  total: Object.keys(CLAUSES).length,
  sharedWith27001: shared
};
