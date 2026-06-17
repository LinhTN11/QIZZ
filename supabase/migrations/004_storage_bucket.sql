-- Create bucket for question images if not exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('question-images', 'question-images', true)
ON CONFLICT (id) DO NOTHING;

-- Set up RLS policies on storage.objects
CREATE POLICY "Allow public read access" ON storage.objects
  FOR SELECT USING (bucket_id = 'question-images');

CREATE POLICY "Allow authenticated upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'question-images' 
    AND auth.role() = 'authenticated'
  );
