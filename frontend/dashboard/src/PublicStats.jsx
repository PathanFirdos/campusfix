import { useEffect, useState } from "react";
import { publicStats } from "./api.js";
import { categoryName } from "./categories.js";

export default function PublicStats() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    publicStats()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <>
      <div className="titlebar">
        <h1>Public numbers</h1>
      </div>
      <p className="muted tight">
        A category appears only when it has at least {data ? data.minimum_shown : 5} complaints, so a
        small number can never point to one person.
      </p>

      {error && <p className="error" role="alert">{error}</p>}
      {!data && !error && <p className="muted">Loading numbers.</p>}

      {data && data.categories.length === 0 && (
        <p className="muted">No category has enough complaints to be shown yet.</p>
      )}

      {data && data.categories.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col" className="num">Complaints</th>
                <th scope="col" className="num">Resolved</th>
              </tr>
            </thead>
            <tbody>
              {data.categories.map((c) => (
                <tr key={c.category_code}>
                  <th scope="row">{categoryName(c.category_code)}</th>
                  <td className="num">{c.total}</td>
                  <td className="num">{c.resolved}</td>
                </tr>
              ))}
              {data.other_categories !== null && (
                <tr>
                  <th scope="row">All smaller categories together</th>
                  <td className="num">{data.other_categories}</td>
                  <td className="num"></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
