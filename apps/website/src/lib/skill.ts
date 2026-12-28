export const parseSkill = (source: string) => {
  const title = /^name: (.+)$/mu.exec(source)?.[1]
  const description = /^description: (.+)$/mu.exec(source)?.[1]

  if (!title || !description) throw new Error('Missing skill metadata')

  return { title, description, href: `/skills/${title}/`, meta: 'Skill', source }
}
