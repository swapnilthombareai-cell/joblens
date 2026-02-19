const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const path = require('path');
const { MOCK_JOBS } = require('./data/mock-jobs');
const { extractSkills } = require('./data/skills-db');

const app = express();
const PORT = process.env.PORT || 3000;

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
 * POST /api/search
 * Search for jobs based on filters. Uses mock data in demo mode.
 */
app.post('/api/search', (req, res) => {
    try {
        const { role, experience, company, location, salaryMin, salaryMax } = req.body;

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
    } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({ success: false, error: 'Search failed' });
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
    console.log(`\n🚀 Job Search Agent running at http://localhost:${PORT}`);
    console.log(`   Mode: Demo (using mock data)\n`);
});
