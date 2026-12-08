import type { CreateProps } from '../shared/types';
import { createRoot } from 'react-dom/client';
import { Workspace, Options, fields } from '../shared/Workspace';
import '@fontsource/baskervville/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-600.css';
function Create({ branches, submit }: CreateProps) {
  return (
    <>
      <h2>New request</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = fields(form);
          const title = form.elements.namedItem('title') as HTMLInputElement;
          const description = form.elements.namedItem(
            'description',
          ) as HTMLTextAreaElement;
          if (data.title.trim().length < 4) {
            title.setCustomValidity(
              'Enter a title with at least 4 characters.',
            );
            title.reportValidity();
            return;
          }
          if (data.description.trim().length < 10) {
            description.setCustomValidity(
              'Enter a description with at least 10 characters.',
            );
            description.reportValidity();
            return;
          }
          submit({
            ...data,
            title: data.title.trim(),
            description: data.description.trim(),
          });
        }}
      >
        <label>
          Title
          <input
            name="title"
            minLength={4}
            maxLength={200}
            required
            onInput={(event) => event.currentTarget.setCustomValidity('')}
          />
        </label>
        <label>
          Branch
          <select name="branchId" required>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <div className="pair">
          <label>
            Category
            <select name="category">
              <Options
                values={[
                  'HARDWARE',
                  'NETWORK',
                  'SOFTWARE',
                  'FACILITIES',
                  'OTHER',
                ]}
              />
            </select>
          </label>
          <label>
            Priority
            <select name="priority">
              <Options values={['NORMAL', 'LOW', 'HIGH', 'URGENT']} />
            </select>
          </label>
        </div>
        <label>
          Description
          <textarea
            name="description"
            minLength={10}
            maxLength={5000}
            required
            onInput={(event) => event.currentTarget.setCustomValidity('')}
          />
        </label>
        <button>Create request</button>
      </form>
    </>
  );
}
const root = document.getElementById('root');
if (!root) throw Error('Application root is missing.');
createRoot(root).render(<Workspace Create={Create} />);
