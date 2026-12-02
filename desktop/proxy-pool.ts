type Candidate = {value:string}

export async function selectProxies<T extends Candidate>(candidates:readonly T[], count:number, repeatOnFailure:boolean, test:(entry:T)=>Promise<boolean>) {
  const values:string[] = []
  let failed = 0
  for (const candidate of candidates) {
    if (values.length === count) break
    if (await test(candidate)) values.push(candidate.value)
    else failed++
  }
  const approved = values.length
  if (repeatOnFailure && failed && approved) {
    while (values.length < count) values.push(values[(values.length-approved)%approved])
  }
  return {values,failed,reused:values.length-approved}
}
