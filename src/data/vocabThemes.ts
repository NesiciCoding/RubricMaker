// Starter vocabulary themes. Schools replace or extend this list in Settings → Teaching; the stored list
// (AppSettings.vocabThemes) wins whenever it exists, so these ids only need to be stable, not exhaustive.
import type { LinkedFrameworkDescriptor, VocabTheme, VocabThemeCategory } from '../types';

function theme(id: string, labelEn: string, labelNl: string, examplesEn: string[]): VocabTheme {
    return { id, labelEn, labelNl, examplesEn };
}

export const DEFAULT_VOCAB_THEME_CATEGORIES: VocabThemeCategory[] = [
    {
        id: 'vt-people',
        labelEn: 'People & relationships',
        labelNl: 'Mensen & relaties',
        color: '#2563eb',
        items: [
            theme('vt-family', 'Family', 'Familie', ['mother', 'cousin', 'grandparents']),
            theme('vt-friends', 'Friends & feelings', 'Vrienden & gevoelens', ['happy', 'worried', 'best friend']),
            theme('vt-appearance', 'Appearance & personality', 'Uiterlijk & karakter', ['tall', 'shy', 'curly hair']),
        ],
    },
    {
        id: 'vt-home',
        labelEn: 'Home & daily life',
        labelNl: 'Thuis & dagelijks leven',
        color: '#0284c7',
        items: [
            theme('vt-house', 'House & furniture', 'Huis & meubels', ['kitchen', 'sofa', 'bedroom']),
            theme('vt-routines', 'Daily routines', 'Dagelijkse routines', ['get up', 'brush teeth', 'commute']),
            theme('vt-clothes', 'Clothes', 'Kleding', ['jacket', 'trainers', 'scarf']),
        ],
    },
    {
        id: 'vt-food',
        labelEn: 'Food & drink',
        labelNl: 'Eten & drinken',
        color: '#ea580c',
        items: [
            theme('vt-fruit-veg', 'Fruit & vegetables', 'Groente & fruit', ['apple', 'carrot', 'cucumber']),
            theme('vt-meals', 'Meals & drinks', 'Maaltijden & drankjes', ['breakfast', 'sandwich', 'lemonade']),
            theme('vt-restaurant', 'Restaurant & cooking', 'Restaurant & koken', ['menu', 'bill', 'fry']),
        ],
    },
    {
        id: 'vt-school',
        labelEn: 'School & work',
        labelNl: 'School & werk',
        color: '#7c3aed',
        items: [
            theme('vt-classroom', 'Classroom & school subjects', 'Klaslokaal & schoolvakken', [
                'homework',
                'ruler',
                'geography',
            ]),
            theme('vt-jobs', 'Jobs & careers', 'Beroepen & carrière', ['nurse', 'engineer', 'apply for a job']),
        ],
    },
    {
        id: 'vt-health',
        labelEn: 'Health & body',
        labelNl: 'Gezondheid & lichaam',
        color: '#dc2626',
        items: [
            theme('vt-body', 'Parts of the body', 'Lichaamsdelen', ['elbow', 'ankle', 'shoulder']),
            theme('vt-illness', 'Illness & healthy living', 'Ziekte & gezond leven', [
                'headache',
                'medicine',
                'exercise',
            ]),
        ],
    },
    {
        id: 'vt-travel',
        labelEn: 'Travel & places',
        labelNl: 'Reizen & plaatsen',
        color: '#0d9488',
        items: [
            theme('vt-transport', 'Transport', 'Vervoer', ['platform', 'ticket', 'cycle']),
            theme('vt-town', 'Town & directions', 'Stad & de weg wijzen', ['crossroads', 'turn left', 'opposite']),
            theme('vt-holidays', 'Holidays & tourism', 'Vakantie & toerisme', ['luggage', 'sightseeing', 'campsite']),
            theme('vt-countries', 'Countries & nationalities', 'Landen & nationaliteiten', [
                'Spain',
                'Dutch',
                'continent',
            ]),
        ],
    },
    {
        id: 'vt-free-time',
        labelEn: 'Free time & culture',
        labelNl: 'Vrije tijd & cultuur',
        color: '#db2777',
        items: [
            theme('vt-hobbies', 'Hobbies & sport', 'Hobby’s & sport', ['knitting', 'match', 'hiking']),
            theme('vt-media', 'Music, film & books', 'Muziek, film & boeken', ['lyrics', 'plot', 'novel']),
            theme('vt-celebrations', 'Celebrations & traditions', 'Feesten & tradities', [
                'birthday',
                'fireworks',
                'wedding',
            ]),
        ],
    },
    {
        id: 'vt-world',
        labelEn: 'The world around us',
        labelNl: 'De wereld om ons heen',
        color: '#16a34a',
        items: [
            theme('vt-weather', 'Weather & seasons', 'Weer & seizoenen', ['drizzle', 'freezing', 'autumn']),
            theme('vt-animals-nature', 'Animals & nature', 'Dieren & natuur', ['hedgehog', 'forest', 'insect']),
            theme('vt-environment', 'Environment & climate', 'Milieu & klimaat', [
                'recycle',
                'pollution',
                'global warming',
            ]),
        ],
    },
    {
        id: 'vt-society',
        labelEn: 'Money, technology & society',
        labelNl: 'Geld, technologie & maatschappij',
        color: '#475569',
        items: [
            theme('vt-shopping', 'Shopping & money', 'Winkelen & geld', ['discount', 'receipt', 'afford']),
            theme('vt-technology', 'Technology & social media', 'Technologie & sociale media', [
                'download',
                'password',
                'post',
            ]),
            theme('vt-society-news', 'News & society', 'Nieuws & maatschappij', ['headline', 'election', 'volunteer']),
        ],
    },
];

/** The school's own theme list when it has one, otherwise the starter set. An emptied list is respected. */
export function getVocabThemeCategories(custom?: VocabThemeCategory[]): VocabThemeCategory[] {
    return custom ?? DEFAULT_VOCAB_THEME_CATEGORIES;
}

export function vocabThemeToFrameworkDescriptor(
    category: VocabThemeCategory,
    item: VocabTheme
): LinkedFrameworkDescriptor {
    return {
        descriptorId: item.id,
        framework: 'vocab',
        categoryId: category.id,
        categoryLabelEn: category.labelEn,
        categoryLabelNl: category.labelNl,
        categoryColor: category.color,
        descriptionEn: item.labelEn,
        descriptionNl: item.labelNl || item.labelEn,
        level: item.level,
    };
}
