require('dotenv').config();
const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const path = require('path');
const { MOCK_JOBS } = require('./data/mock-jobs');
const { extractSkills } = require('./data/skills-db');

const app = express();
const PORT = process.env.PORT || 3000;

// JSearch API config (RapidAPI)
const JSEARCH_API_KEY = process.env.JSEARCH_API_KEY || '';
const JSEARCH_HOST = 'jsearch.p.rapidapi.com';
const USE_LIVE_API = !!JSEARCH_API_KEY;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Configure multer for resume uploads
const storage = multer.memoryStorage();
const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') {
            cb(null, true);
        } else {
            cb(new Error('Only PDF files are allowed'), false);
        }
    }
});

// ─── API ROUTES ─────────────────────────────────────────────

/**
 * GET /api/mode
 * Return whether live API or demo mode is active.
 */
app.get('/api/mode', (req, res) => {
    res.json({ mode: USE_LIVE_API ? 'live' : 'demo' });
});

/**
 * POST /api/search
 * Search for jobs. Uses JSearch API if key is set, otherwise mock data.
 */
app.post('/api/search', async (req, res) => {
    try {
        const { role, experience, company, location, salaryMin, salaryMax } = req.body;

        if (USE_LIVE_API) {
            // ── LIVE JSearch API ──────────────────
            const results = await searchJSearchAPI({ role, experience, company, location });
            res.json({
                success: true,
                count: results.length,
                jobs: results,
                mode: 'live'
            });
        } else {
            // ── DEMO MODE (mock data) ────────────
            let results = [...MOCK_JOBS];

            // Filter by role/title
            if (role && role.trim()) {
                const roleTerms = role.toLowerCase().split(/\s+/);
                results = results.filter(job => {
                    const jobText = `${job.title} ${job.description} ${job.requirements.join(' ')}`.toLowerCase();
                    return roleTerms.some(term => jobText.includes(term));
                });
            }

            // Filter by experience
            if (experience) {
                const userExp = parseInt(experience);
                results = results.filter(job => {
                    const match = job.experience.match(/(\d+)/);
                    if (!match) return true;
                    const requiredExp = parseInt(match[1]);
                    return userExp >= requiredExp || Math.abs(userExp - requiredExp) <= 2;
                });
            }

            // Filter by company
            if (company && company.trim()) {
                const companyLower = company.toLowerCase();
                results = results.filter(job =>
                    job.company.toLowerCase().includes(companyLower)
                );
            }

            // Filter by location
            if (location && location.trim()) {
                const locationLower = location.toLowerCase();
                results = results.filter(job =>
                    job.location.toLowerCase().includes(locationLower) ||
                    job.location.toLowerCase() === 'remote'
                );
            }

            // Filter by salary range
            if (salaryMin) {
                const min = parseInt(salaryMin);
                results = results.filter(job => job.salary.max >= min);
            }
            if (salaryMax) {
                const max = parseInt(salaryMax);
                results = results.filter(job => job.salary.min <= max);
            }

            // Add relative time display
            results = results.map(job => ({
                ...job,
                postedAgo: getTimeAgo(job.postedDate)
            }));

            res.json({
                success: true,
                count: results.length,
                jobs: results,
                mode: 'demo'
            });
        }
    } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({ success: false, error: 'Search failed: ' + error.message });
    }
});

/**
 * POST /api/parse-resume
 * Upload and parse a PDF resume to extract skills.
 */
app.post('/api/parse-resume', upload.single('resume'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'No file uploaded' });
        }

        const pdfData = await pdfParse(req.file.buffer);
        const text = pdfData.text;
        const skills = extractSkills(text);

        // Group skills by category
        const grouped = {};
        for (const s of skills) {
            if (!grouped[s.category]) grouped[s.category] = [];
            grouped[s.category].push(s.skill);
        }

        res.json({
            success: true,
            fileName: req.file.originalname,
            pageCount: pdfData.numpages,
            skills: skills.map(s => s.skill),
            skillsByCategory: grouped,
            totalSkills: skills.length,
            rawTextLength: text.length
        });
    } catch (error) {
        console.error('Resume parse error:', error);
        res.status(500).json({ success: false, error: 'Failed to parse resume' });
    }
});

/**
 * POST /api/match-jobs
 * Score and rank jobs against user's skills.
 */
app.post('/api/match-jobs', (req, res) => {
    try {
        const { jobs, skills, preferences } = req.body;

        if (!jobs || !skills) {
            return res.status(400).json({ success: false, error: 'Jobs and skills are required' });
        }

        const userSkills = skills.map(s => s.toLowerCase());
        const prefLocation = (preferences?.location || '').toLowerCase();
        const prefCompany = (preferences?.company || '').toLowerCase();

        const scored = jobs.map(job => {
            let score = 0;
            let matchedSkills = [];
            let totalJobSkills = job.requirements.length;

            // Skill match scoring (0–60 points)
            for (const req of job.requirements) {
                const reqLower = req.toLowerCase();
                if (userSkills.some(s => reqLower.includes(s) || s.includes(reqLower))) {
                    matchedSkills.push(req);
                }
            }
            const skillMatchRatio = totalJobSkills > 0 ? matchedSkills.length / totalJobSkills : 0;
            score += Math.round(skillMatchRatio * 60);

            // Recency scoring (0–20 points)
            const daysSincePosted = Math.floor(
                (Date.now() - new Date(job.postedDate).getTime()) / (1000 * 60 * 60 * 24)
            );
            if (daysSincePosted <= 1) score += 20;
            else if (daysSincePosted <= 3) score += 15;
            else if (daysSincePosted <= 7) score += 10;
            else if (daysSincePosted <= 14) score += 5;

            // Location match scoring (0–10 points)
            if (prefLocation && (
                job.location.toLowerCase().includes(prefLocation) ||
                job.location.toLowerCase() === 'remote'
            )) {
                score += 10;
            }

            // Company match scoring (0–10 points)
            if (prefCompany && job.company.toLowerCase().includes(prefCompany)) {
                score += 10;
            }

            return {
                ...job,
                matchScore: score,
                matchPercentage: Math.min(Math.round((score / 100) * 100), 100),
                matchedSkills,
                unmatchedSkills: job.requirements.filter(r => !matchedSkills.includes(r)),
                skillMatchRatio: Math.round(skillMatchRatio * 100)
            };
        });

        // Sort by match score descending
        scored.sort((a, b) => b.matchScore - a.matchScore);

        res.json({
            success: true,
            jobs: scored,
            totalMatched: scored.filter(j => j.matchScore > 0).length
        });
    } catch (error) {
        console.error('Match error:', error);
        res.status(500).json({ success: false, error: 'Matching failed' });
    }
});

// ─── JSEARCH API INTEGRATION ────────────────────────────────

async function searchJSearchAPI({ role, experience, company, location }) {
    // Build query — focus on India
    let query = role || 'Software Engineer';
    if (company) query += ` ${company}`;
    const searchLocation = location || 'India';

    const params = new URLSearchParams({
        query: `${query} in ${searchLocation}`,
        page: '1',
        num_pages: '3',
        country: 'in',
        date_posted: 'month'
    });

    if (experience) {
        const exp = parseInt(experience);
        if (exp <= 2) params.set('employment_types', 'INTERN,FULLTIME');
    }

    const url = `https://${JSEARCH_HOST}/search?${params.toString()}`;

    const response = await fetch(url, {
        method: 'GET',
        headers: {
            'x-rapidapi-key': JSEARCH_API_KEY,
            'x-rapidapi-host': JSEARCH_HOST
        }
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`JSearch API error (${response.status}): ${errText}`);
    }

    const data = await response.json();

    if (!data.data || data.data.length === 0) {
        return [];
    }

    // Transform JSearch response to our format
    return data.data.map((job, i) => transformJSearchJob(job, i));
}

function transformJSearchJob(job, index) {
    // Extract salary — JSearch provides min/max salary
    let salary = null;
    if (job.job_min_salary && job.job_max_salary) {
        const currency = job.job_salary_currency === 'INR' ? 'INR' : (job.job_salary_currency || 'INR');
        let min = job.job_min_salary;
        let max = job.job_max_salary;

        // JSearch sometimes returns monthly salary — convert to annual
        if (job.job_salary_period === 'MONTH') {
            min = min * 12;
            max = max * 12;
        } else if (job.job_salary_period === 'HOUR') {
            min = min * 2080; // ~40h/week
            max = max * 2080;
        }

        salary = { min: Math.round(min), max: Math.round(max), currency };
    } else {
        // Default estimated salary for Indian market
        salary = { min: 800000, max: 2500000, currency: 'INR' };
    }

    // Extract skills from description
    const description = job.job_description || '';
    const requirements = extractRequirementsFromDescription(description);

    // Build experience string
    let experience = '2+';
    if (job.job_required_experience) {
        if (job.job_required_experience.required_experience_in_months) {
            const years = Math.round(job.job_required_experience.required_experience_in_months / 12);
            experience = `${years}+`;
        } else if (job.job_required_experience.experience_mentioned) {
            experience = job.job_required_experience.no_experience_required ? '0-1' : '2+';
        }
    }

    // Build location
    let locationStr = 'India';
    if (job.job_city && job.job_state) {
        locationStr = `${job.job_city}, ${job.job_state}`;
    } else if (job.job_city) {
        locationStr = `${job.job_city}, India`;
    }
    if (job.job_is_remote) {
        locationStr = locationStr === 'India' ? 'Remote' : `${locationStr} (Remote)`;
    }

    return {
        id: job.job_id || `live-${index}`,
        title: job.job_title || 'Untitled Position',
        company: job.employer_name || 'Unknown Company',
        location: locationStr,
        type: job.job_employment_type === 'FULLTIME' ? 'Full-time' :
            job.job_employment_type === 'PARTTIME' ? 'Part-time' :
                job.job_employment_type === 'INTERN' ? 'Internship' :
                    job.job_employment_type === 'CONTRACTOR' ? 'Contract' : 'Full-time',
        salary,
        postedDate: job.job_posted_at_datetime_utc || new Date().toISOString(),
        description: truncateDescription(description),
        requirements,
        experience,
        applyUrl: job.job_apply_link || '#',
        logo: job.employer_logo || `https://logo.clearbit.com/${(job.employer_website || '').replace(/https?:\/\//, '')}`,
        source: job.job_publisher || 'JSearch',
        postedAgo: getTimeAgo(job.job_posted_at_datetime_utc || new Date().toISOString())
    };
}

function extractRequirementsFromDescription(desc) {
    if (!desc) return [];

    const techKeywords = [
        'JavaScript', 'TypeScript', 'React', 'Angular', 'Vue.js', 'Node.js',
        'Python', 'Java', 'C\\+\\+', 'C#', 'Go', 'Golang', 'Rust', 'Ruby',
        'Swift', 'Kotlin', 'Flutter', 'Dart', 'React Native',
        'SQL', 'PostgreSQL', 'MongoDB', 'MySQL', 'Redis', 'Kafka',
        'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform',
        'Machine Learning', 'Deep Learning', 'TensorFlow', 'PyTorch',
        'REST API', 'GraphQL', 'gRPC', 'Microservices',
        'Git', 'CI/CD', 'Jenkins', 'Linux', 'Agile', 'Scrum',
        'HTML', 'CSS', 'Sass', 'Webpack', 'Spring Boot',
        'Figma', 'UI Design', 'UX Design',
        'Spark', 'Hadoop', 'Airflow', 'ETL', 'Data Pipeline',
        'NLP', 'Computer Vision', 'Transformers', 'LLM',
        'Django', 'Flask', 'Express', 'FastAPI',
        'Testing', 'Selenium', 'Cypress', 'Jest',
        'Tableau', 'Power BI', 'Excel',
        'Solidity', 'Blockchain', 'Web3',
        'iOS', 'Android', 'SwiftUI', 'UIKit'
    ];

    const found = new Set();
    const descUpper = desc;

    for (const kw of techKeywords) {
        const regex = new RegExp(`\\b${kw}\\b`, 'i');
        if (regex.test(descUpper)) {
            // Normalize casing
            const normalized = kw.replace(/\\\+/g, '+');
            found.add(normalized);
        }
    }

    const skills = Array.from(found).slice(0, 12); // Cap at 12 skills
    return skills.length > 0 ? skills : ['Software Development'];
}

function truncateDescription(desc) {
    if (!desc) return 'No description available.';
    // Clean up: remove excessive whitespace, HTML tags
    const cleaned = desc
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (cleaned.length <= 300) return cleaned;
    return cleaned.substring(0, 297) + '...';
}

// ─── HELPERS ────────────────────────────────────────────────

function getTimeAgo(dateStr) {
    const now = new Date();
    const posted = new Date(dateStr);
    const diffMs = now - posted;
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffHours < 1) return 'Just now';
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return '1 day ago';
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
    return `${Math.floor(diffDays / 30)}mo ago`;
}

// Error handling middleware
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        return res.status(400).json({ success: false, error: `Upload error: ${err.message}` });
    }
    if (err.message === 'Only PDF files are allowed') {
        return res.status(400).json({ success: false, error: err.message });
    }
    console.error(err);
    res.status(500).json({ success: false, error: 'Internal server error' });
});

// Start server
app.listen(PORT, () => {
    console.log(`\n🚀 JobLens running at http://localhost:${PORT}`);
    console.log(`   Mode: ${USE_LIVE_API ? '🟢 Live (JSearch API)' : '🟡 Demo (mock data)'}`);
    if (!USE_LIVE_API) {
        console.log(`   Set JSEARCH_API_KEY env var for real-time job listings\n`);
    }
});
