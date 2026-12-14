export interface QuestionItem {
  id: string
  text: string
  type: 'single_choice' | 'text'
  options?: string[]
}

export interface BranchingRule {
  id: string
  if_question_id: string
  equals_value: string
  hide_question_ids: string[]
}

export function getVisibleQuestions(
  questions: QuestionItem[],
  rules: BranchingRule[],
  answers: Record<string, string>
): QuestionItem[] {
  const hidden = new Set<string>()
  for (const rule of rules) {
    const val = answers[rule.if_question_id]
    if (!val || val === rule.equals_value) {
      for (const qid of rule.hide_question_ids) {
        hidden.add(qid)
      }
    }
  }
  return questions.filter((q) => !hidden.has(q.id))
}
