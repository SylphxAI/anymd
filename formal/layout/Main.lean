import Std

-- The authoring order is known before any boxes are placed. Each column
-- is one paragraph of distinct lines. The renderer never sees this split.
def order (rows : Nat) (two : Bool) : List Nat :=
  List.range rows ++ (if two then (List.range rows).map (rows + ·) else [])

theorem conservation (n : Nat) (two : Bool) :
    order n two = List.range (if two then n + n else n) := by
  cases two <;> simp [order, List.range_add]

theorem leftBeforeRight (n i j : Nat) (h : i < n) : i < n + j := by omega

#print axioms conservation
#print axioms leftBeforeRight

def label (i : Nat) := "albatrossnavigationline" ++ toString i ++ "."

def main : IO Unit := do
  for n in [3:8] do
    for two in [false, true] do
      let ids := order n two
      let paragraph := fun xs : List Nat => String.intercalate " " (xs.map label)
      let text := paragraph (ids.take n) ++
        (if two then "\\n\\n" ++ paragraph (ids.drop n) else "")
      IO.println s!"{n}\t{String.intercalate "," (ids.map label)}\t{text}"
