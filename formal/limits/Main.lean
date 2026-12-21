import Spec

-- Flat NDJSON arrays of unsigned integers. The final field selects the counter.
def run (line : String) : Option String := do
  let row := line.trimAscii.toString
  guard (row.startsWith "[" && row.endsWith "]")
  let fields := ((row.drop 1).dropEnd 1).toString.splitOn ","
  let [a,b,x,y,f,n,o] ← fields.mapM String.toNat? | none
  guard (o ≤ 1)
  let t := charge ⟨x,y,f⟩ a b n (o == 1)
  return "[" ++ toString t.output ++ "," ++ toString t.inflated ++ "," ++ toString t.failure ++ "]"

def main : IO Unit := do
  let stdin ← IO.getStdin
  let stdout ← IO.getStdout
  repeat
    let line ← stdin.getLine
    if line.isEmpty then break
    let some result := run line | throw (IO.userError "invalid request")
    stdout.putStrLn result
    stdout.flush
