/**
 * Curated skills database organized by category.
 * Used for extracting skills from resumes and matching against job requirements.
 */

const SKILLS_DB = {
  'Frontend': [
    'html', 'css', 'javascript', 'typescript', 'react', 'reactjs', 'react.js',
    'angular', 'angularjs', 'vue', 'vuejs', 'vue.js', 'svelte', 'next.js',
    'nextjs', 'nuxt', 'nuxtjs', 'gatsby', 'webpack', 'vite', 'babel',
    'sass', 'scss', 'less', 'tailwind', 'tailwindcss', 'bootstrap',
    'material-ui', 'mui', 'chakra', 'styled-components', 'redux', 'mobx',
    'zustand', 'graphql', 'apollo', 'storybook', 'jest', 'cypress',
    'playwright', 'selenium', 'responsive design', 'accessibility', 'a11y',
    'pwa', 'web components', 'shadow dom', 'service workers', 'webgl',
    'three.js', 'd3', 'd3.js', 'canvas', 'svg', 'animation', 'gsap',
    'framer motion', 'jquery', 'ember', 'backbone'
  ],

  'Backend': [
    'node', 'nodejs', 'node.js', 'express', 'expressjs', 'fastify', 'koa',
    'nestjs', 'nest.js', 'python', 'django', 'flask', 'fastapi',
    'java', 'spring', 'spring boot', 'springboot', 'hibernate',
    'c#', 'csharp', '.net', 'dotnet', 'asp.net',
    'ruby', 'rails', 'ruby on rails', 'sinatra',
    'go', 'golang', 'gin', 'echo',
    'rust', 'actix', 'rocket',
    'php', 'laravel', 'symfony', 'codeigniter',
    'scala', 'akka', 'play framework',
    'elixir', 'phoenix',
    'rest', 'restful', 'api', 'microservices', 'grpc', 'websocket',
    'oauth', 'jwt', 'authentication', 'authorization'
  ],

  'Database': [
    'sql', 'mysql', 'postgresql', 'postgres', 'sqlite', 'oracle',
    'mongodb', 'mongoose', 'dynamodb', 'cassandra', 'couchdb',
    'redis', 'memcached', 'elasticsearch', 'elastic',
    'firebase', 'firestore', 'supabase',
    'prisma', 'sequelize', 'typeorm', 'knex',
    'nosql', 'database design', 'data modeling',
    'indexing', 'query optimization', 'stored procedures'
  ],

  'Cloud & DevOps': [
    'aws', 'amazon web services', 'ec2', 's3', 'lambda', 'cloudformation',
    'azure', 'microsoft azure', 'gcp', 'google cloud', 'cloud platform',
    'docker', 'kubernetes', 'k8s', 'helm', 'istio',
    'terraform', 'ansible', 'puppet', 'chef',
    'ci/cd', 'jenkins', 'github actions', 'gitlab ci', 'circleci',
    'travis ci', 'argo', 'spinnaker',
    'nginx', 'apache', 'caddy', 'load balancing',
    'linux', 'bash', 'shell scripting', 'unix',
    'monitoring', 'prometheus', 'grafana', 'datadog', 'new relic',
    'logging', 'elk', 'splunk', 'cloudwatch',
    'serverless', 'cloud functions', 'fargate', 'ecs', 'eks'
  ],

  'Data & ML': [
    'machine learning', 'ml', 'deep learning', 'dl',
    'artificial intelligence', 'ai', 'neural networks',
    'tensorflow', 'pytorch', 'keras', 'scikit-learn', 'sklearn',
    'pandas', 'numpy', 'scipy', 'matplotlib', 'seaborn',
    'nlp', 'natural language processing', 'computer vision', 'cv',
    'data science', 'data analysis', 'data engineering',
    'big data', 'hadoop', 'spark', 'apache spark', 'kafka',
    'etl', 'data pipeline', 'airflow', 'dbt',
    'tableau', 'power bi', 'looker', 'metabase',
    'statistics', 'regression', 'classification', 'clustering',
    'recommendation systems', 'reinforcement learning',
    'llm', 'large language models', 'gpt', 'transformers', 'bert',
    'langchain', 'hugging face', 'openai', 'generative ai'
  ],

  'Mobile': [
    'ios', 'swift', 'swiftui', 'objective-c', 'uikit',
    'android', 'kotlin', 'java', 'jetpack compose',
    'react native', 'flutter', 'dart', 'xamarin',
    'ionic', 'capacitor', 'cordova',
    'mobile development', 'responsive', 'cross-platform',
    'app store', 'play store', 'push notifications',
    'core data', 'realm', 'sqlite'
  ],

  'Design & UX': [
    'figma', 'sketch', 'adobe xd', 'photoshop', 'illustrator',
    'invision', 'zeplin', 'principle', 'protopie',
    'ui design', 'ux design', 'user research', 'wireframing',
    'prototyping', 'design systems', 'interaction design',
    'visual design', 'typography', 'color theory',
    'usability testing', 'user testing', 'personas',
    'information architecture', 'user flows', 'journey mapping'
  ],

  'Project & Methodology': [
    'agile', 'scrum', 'kanban', 'lean', 'waterfall',
    'jira', 'confluence', 'trello', 'asana', 'notion',
    'git', 'github', 'gitlab', 'bitbucket', 'version control',
    'code review', 'pair programming', 'tdd', 'bdd',
    'ci/cd', 'devops', 'sre', 'site reliability',
    'project management', 'product management', 'stakeholder management',
    'technical leadership', 'team lead', 'mentoring'
  ],

  'Security': [
    'cybersecurity', 'information security', 'infosec',
    'penetration testing', 'pen testing', 'ethical hacking',
    'owasp', 'sast', 'dast', 'vulnerability assessment',
    'encryption', 'ssl', 'tls', 'https',
    'soc', 'siem', 'ids', 'ips', 'firewall',
    'compliance', 'gdpr', 'hipaa', 'pci-dss', 'soc2',
    'identity management', 'iam', 'sso', 'mfa',
    'zero trust', 'devsecops'
  ]
};

/**
 * Flatten all skills into a single searchable array
 */
function getAllSkills() {
  const all = [];
  for (const category of Object.keys(SKILLS_DB)) {
    for (const skill of SKILLS_DB[category]) {
      all.push({ skill: skill.toLowerCase(), category });
    }
  }
  return all;
}

/**
 * Extract skills from a text block (e.g., resume content)
 */
function extractSkills(text) {
  const normalizedText = text.toLowerCase();
  const allSkills = getAllSkills();
  const found = new Map();

  for (const { skill, category } of allSkills) {
    // Use word boundary matching for short skills
    const pattern = skill.length <= 3
      ? new RegExp(`\\b${escapeRegex(skill)}\\b`, 'i')
      : new RegExp(`(?:^|[\\s,;.()\\[\\]{}|/\\-])${escapeRegex(skill)}(?:[\\s,;.()\\[\\]{}|/\\-]|$)`, 'i');

    if (pattern.test(normalizedText)) {
      if (!found.has(skill)) {
        found.set(skill, { skill: capitalize(skill), category });
      }
    }
  }

  return Array.from(found.values());
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function capitalize(str) {
  return str.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

module.exports = { SKILLS_DB, getAllSkills, extractSkills };
