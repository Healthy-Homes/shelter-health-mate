// src/types/checklist.ts - Enhanced with Sections and N/A Support

export interface ResponseOption {
  value: string;
  label: string;
  weight?: number;
}

export interface ChecklistItem {
  checklist_id?: string;
  item_id: string;
  category?: string;
  subcategory?: string;
  section: string;                    // NEW: Section grouping
  section_order?: number;             // NEW: Order within section
  question_key?: string;
  question_text: string;              // NEW: Human-readable question
  question_type?: 'assessment' | 'action';
  response_type: 'binary' | 'scale' | 'multiple_choice' | 'numeric' | 'multi_select';
  
  // FIXED: Allow both old string format and new array format
  response_options: ResponseOption[] | string;
  
  // ADDED: New simplified risk scoring fields
  risk_score_yes?: number;
  risk_score_no?: number;
  priority: Priority;
  explanation?: string;
  
  // KEPT: Original complex scoring fields for backward compatibility
  risk_weight?: number;
  risk_category?: RiskCategory;
  frequency?: Frequency;
  region?: 'US' | 'Taiwan';
  requires_action?: 'yes' | 'no';
  dependencies?: string;
  help_key?: string;

  // Show this question only when another answer matches
  conditional?: { question_id: string; value?: string; value_not?: string | string[] };
  // Offer a free-text box when "other" is chosen (stored under `<item_id>__other`)
  other_specify?: boolean;
  // Limits for numeric questions
  min?: number;
  max?: number;
}

export type RiskCategory = 
  | 'structural'
  | 'fire_safety'
  | 'electrical_safety'
  | 'water_damage'
  | 'flooding'
  | 'air_quality'
  | 'pest_health'
  | 'injury'
  | 'ventilation'
  | 'freeze_damage'
  | 'privacy'
  | 'social_determinant'
  | 'energy_efficiency'              // NEW: For insulation/efficiency
  | 'chemical_safety'               // NEW: For hazardous materials
  | 'none';

export type Frequency = 
  | 'initial'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'periodic'
  | 'biannual'
  | 'annual'
  | 'every_3_years'
  | 'every_5_years'
  | 'as_needed';

export type Priority = 'critical' | 'high' | 'medium' | 'low' | 'none';
export type Urgency = 'critical' | 'high' | 'medium' | 'low' | 'none';
export type CompletenessFlag = 'complete' | 'incomplete' | 'potentially_deficient';

export interface UserResponse {
  item_id: string;
  value: string;
  timestamp: Date;
}

export interface ResponseMap {
  [item_id: string]: string;
}

export interface SectionNotes {
  [section_name: string]: string;      // NEW: Notes per section (200 char limit)
}

export interface ItemRiskAssessment {
  item_id: string;
  category: string;
  subcategory?: string;
  risk_category?: RiskCategory;
  risk_score: number;
  urgency?: Urgency;
  requires_action?: boolean;
  intervention_needed?: boolean;
  raw_response: string;
  response_score?: number;
  is_na_response?: boolean;            // NEW: Track N/A responses
}

export interface OverallRiskAssessment {
  overall_risk_score?: number;
  risk_score: number;                 // NEW: Simplified risk score
  risk_level: 'critical' | 'high' | 'medium' | 'low';
  total_items?: number;
  total_questions: number;            // NEW: Simplified total
  issues_found?: number;
  questions_with_issues: number;      // NEW: Simplified issues count
  critical_issues?: number;
  high_risk_issues?: number;
  actions_needed?: number;
  completion_rate: number;
  na_count?: number;                  // NEW: Count of N/A responses
  na_percentage?: number;             // NEW: Percentage of N/A responses
  completeness_flag?: CompletenessFlag; // NEW: Completeness assessment
  priority_interventions: ItemRiskAssessment[];
}

export interface InterventionRecommendation {
  category: string;
  priority: 'immediate' | 'high' | 'medium' | 'low';
  intervention_type: 'critical_safety' | 'preventive_maintenance' | 'improvement' | 'monitoring';
  items: string[];
  estimated_cost: 'low' | 'low_moderate' | 'moderate' | 'high' | 'varies';
  timeline: 'immediate' | '1_week' | '1_4_weeks' | '1_3_months' | 'annual';
  professional_required: boolean;
}

export interface ChecklistProgress {
  total: number;
  completed: number;
  percentage: number;
  remaining: number;
  current_section?: string;           // NEW: Current section being completed
  sections_completed?: number;        // NEW: Number of sections completed
  total_sections?: number;            // NEW: Total number of sections
}

export interface ChecklistInfo {
  id: string;
  name: string;
  region: string;
  description?: string;
  total_sections?: number;            // NEW: Number of sections in checklist
}

export interface SectionProgress {
  section_name: string;
  total_questions: number;
  answered_questions: number;
  percentage: number;
  is_complete: boolean;
}

export interface AssessmentSession {
  checklist_info: ChecklistInfo;
  home_checklist_type: 'taiwan' | 'us' | null;
  include_sdoh: boolean;
  responses: ResponseMap;
  section_notes: SectionNotes;
  current_section?: string;
  started_at: Date;
  last_updated: Date;
}

/** Everything the export services need to know about one completed visit. */
export interface AssessmentRecord {
  /** Random ID created at the start of the visit; links the PDF, FHIR and CSV exports. */
  assessmentId: string;
  assessmentType: string;
  /** ISO timestamp of when consent was given and the visit started. */
  startedAt: string;
  residentName: string;
  numberOfResidents: number;
  tenureMonths: string;
}

export interface AssessmentResults {
  assessmentId?: string;
  assessmentType?: string;
  risk_score: number;
  risk_level: string;
  questions_with_issues: number;
  priority_interventions: ItemRiskAssessment[];
  sectionScores?: Record<string, number>;
}
