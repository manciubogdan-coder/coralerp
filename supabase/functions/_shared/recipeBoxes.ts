import { seniorSqlAll } from './senior.ts';
import { bindCartonBoxes, readCartonBoxDefinitions, recipeBoxes } from './recipeBoxesRules.ts';
import type { RecipeRow } from './recipeCaseRules.ts';

export const RECIPE_BOX_SQL = `SELECT v.ArticolId pa,p.Cod pcode,p.Denumire pname,v.PKArticoleCompuseHVersiuni vid,
  CAST(v.Cantitate AS float) vq,CAST(v.IsImplicit AS int) impl,CONVERT(char(10),v.DataStart,120) ds,
  d.ArticolId id,a.Denumire name,CAST(d.Cantitate AS float) q,um.Cod um
  FROM dbo.DArticoleCompuseHVersiuni v WITH (NOLOCK) JOIN dbo.D_Articole p WITH (NOLOCK) ON p.Articol_ID=v.ArticolId
  LEFT JOIN dbo.DArticoleCompuseD d WITH (NOLOCK) ON d.FKArticoleCompuseHVersiuni=v.PKArticoleCompuseHVersiuni
    AND d.ArticolId<>v.ArticolId AND ISNULL(d.IsProdusPrincipal,0)=0 AND d.ArticolId IN
    (SELECT Articol_ID FROM dbo.D_Articole WITH (NOLOCK) WHERE Denumire LIKE '%CUTI%' OR Denumire LIKE '%CARTON%'
      OR Denumire LIKE '%LAZI%' OR Denumire LIKE '%NAVET%' OR Denumire LIKE '%POLISTIREN%')
  LEFT JOIN dbo.D_Articole a WITH (NOLOCK) ON a.Articol_ID=d.ArticolId
  LEFT JOIN dbo.D_Articole_UM um WITH (NOLOCK) ON um.UM_ID=d.UMId
  WHERE v.IsActiv=1 AND EXISTS (SELECT 1 FROM dbo.DArticoleCompuseD x WITH (NOLOCK)
    WHERE x.FKArticoleCompuseHVersiuni=v.PKArticoleCompuseHVersiuni AND x.ArticolId<>v.ArticolId AND ISNULL(x.IsProdusPrincipal,0)=0)`;

export async function readRecipeBoxes(sb: Parameters<typeof seniorSqlAll>[0] & { from: (table: string) => any }) {
  const [rows, definitions] = await Promise.all([
    seniorSqlAll(sb, RECIPE_BOX_SQL, 'v.PKArticoleCompuseHVersiuni,d.ArticolId'),
    readCartonBoxDefinitions(sb),
  ]);
  const direct = recipeBoxes(rows as RecipeRow[]);
  const boxes = bindCartonBoxes(direct, definitions);
  return { boxes, checked: direct.length, source: 'Senior — rețete active' };
}